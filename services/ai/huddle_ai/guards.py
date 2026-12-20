"""Ambiguity guards for the organizer chat.

A model answer can be fluent and still wrong in the places where the organizer was vague: it fills
in a date nobody gave, picks AM for "at 7", invents a capacity or an entrance. Guests act on this
page, so these checks are plain code, run on every model answer after it is parsed.

The rule is the same everywhere: a *new or changed* fact has to be traceable to something the
organizer wrote. If it is not, the change is undone, the draft says so in `reply`, and the
question goes to the top of `followUps`. Nothing here blocks a request; it only refuses to guess.
`enforce_venue_grounding` (grounding.py) covers new venue names and runs first.
"""

from __future__ import annotations

import re

from .grounding import _tokens, is_grounded
from .schemas import AssistResult, EventDetails, Location

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_REMOVE_CUE = re.compile(
    r"\b(remove|delete|drop|cancel|cancell?ed|scrap|skip|replace|instead of|no longer|merge|combine|hata|hatao|"
    r"rid of|ditch|cut|without|anymore|any more|call(ed)? off|(take|taking|leave|leaving|call|calling)\b.{0,60}\b(out|off))\b|"
    r"(\bnot|n['’]t)\b.{0,30}\b(happening|doing|having)\b", re.I)
_MONTHS = r"jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec"
_DAYS = r"mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun"
_DATE_CUE = re.compile(
    rf"\b\d{{1,2}}[-/.]\d{{1,2}}\b|\b\d{{4}}-\d{{2}}-\d{{2}}\b|\b\d{{1,2}}(st|nd|rd|th)\b|"
    rf"\b({_MONTHS})[a-z]*\b|\b({_DAYS})[a-z]*\b|\b(today|tomorrow|tonight|next|this|aaj|kal|parso)\b", re.I)
_TIME_CUE = re.compile(
    r"\b\d{1,2}:\d{2}\b|\b\d{1,2}\s*(a?am|a?pm|a\.m\.?|p\.m\.?|baje|bje|hrs|o'clock)\b|"
    r"\b(noon|midnight|morning|afternoon|evening|night|subah|dopahar|shaam|raat)\b", re.I)
_RELATIVE_CUE = re.compile(
    r"\b(minutes?|mins?|hours?|hrs?|days?|weeks?|later|earlier|postpone[d]?|delay(ed)?|advance|push(ed)?|"
    r"extend(ed)?|shorten(ed)?|half an hour|baad|pehle|ghanta|ghante)\b", re.I)
# "at 7" with no am/pm: skip when the number is a quantity ("at 7 tables"), a date ("by 12 Dec",
# "from 10 to 14 Dec") or already marked.
_BARE_HOUR = re.compile(r"\b(?:at|from|till|until|by|@)\s+(\d{1,2})(?::(\d{2}))?(?!\d)(?!\s*(?:a?am|a?pm|a\.m|p\.m|baje|bje|hrs|hours?|"
                        r"minutes?|mins?|people|guests?|seats?|rooms?|tables?|:|st\b|nd\b|rd\b|th\b|[-/.]\d|"
                        rf"(?:(?:to|till|until|-|–)\s*\d{{1,2}}\s*)?(?:of\s+)?(?:{_MONTHS})[a-z]*\b))", re.I)
# One "PM" or "in the evening" settles the other times in the same message ("from 5 to 8 PM").
_DAY_HALF = re.compile(
    r"\d\s*(a?am|a?pm|a\.m|p\.m)\b|\b(noon|midnight|morning|afternoon|evening|at night|subah|dopahar|shaam|raat)\b", re.I)
_INDOOR_CUE = re.compile(r"\b(indoor|indoors|inside|outdoor|outdoors|outside|open[- ]air|covered|roof|hall|room|andar|bahar)\b", re.I)
_ACCESS_WORDS = {"ramp", "lift", "elevator", "wheelchair", "step-free", "stepfree", "quiet", "seating", "accessible",
                 "braille", "interpreter", "parking", "toilet", "restroom", "handrail", "signage"}


def apply_guards(result: AssistResult, current: EventDetails | None, message: str, said: str, today: str,
                 previous: str = "") -> AssistResult:
    event = result.event
    if event is None:
        return result
    before = current.dump() if current else None
    notes: list[str] = []
    asks: list[str] = []
    forget: list[str] = []

    def revert(note: str, ask: str, *words: str) -> None:
        notes.append(note)
        asks.append(ask)
        forget.extend(words)

    forget.extend(_restore_removed(event, current, message, notes))
    _contact_email(event, current, said, revert)
    _capacity(event, current, said, revert)
    # A short answer to my own question ("AM", "yes, 5") carries the cues of the message before it.
    cue_text = f"{previous} {message}" if previous and len(message.split()) <= 4 else message
    _times(event, current, cue_text, said, today, notes, asks, revert)
    _places(event, current, said, revert)
    _people_and_zone(event, current, said, revert)
    _guest_notes(event, current, said, revert)
    _bare_hours(message, notes, asks)

    # A guard that undid everything leaves nothing to publish: answer instead of showing an empty diff.
    if before is not None and forget and event.dump() == before:
        result.event = None
        result.change_summary = []
    elif forget:
        pattern = re.compile("|".join(re.escape(w) for w in forget), re.I)
        result.change_summary = [line for line in result.change_summary if not pattern.search(line)]

    if notes:
        joined = " ".join(dict.fromkeys(notes))
        # If nothing is left to apply, the model's "I've updated..." would be false: say only what happened.
        result.reply = joined if result.event is None and forget else f"{result.reply.rstrip()} {joined}".strip()
    if asks:
        result.follow_ups = list(dict.fromkeys([*asks, *result.follow_ups]))[:3]
    return result


# ── individual guards ────────────────────────────────────────────────────────


def _restore_removed(event: EventDetails, current: EventDetails | None, message: str, notes: list[str]) -> list[str]:
    """Sessions and venues disappear only when the organizer asked for it. Returns the names put back."""
    restored: list[str] = []
    if current is None or _REMOVE_CUE.search(message):
        return restored
    for kind in ("sessions", "locations"):
        have = {item.id for item in getattr(event, kind)}
        missing = [item for item in getattr(current, kind) if item.id not in have]
        for item in missing:
            getattr(event, kind).append(item.model_copy(deep=True))
        if missing:
            restored += [getattr(i, "title", None) or i.name for i in missing]
            notes.append(f"I kept {', '.join(restored[:3])}, because you didn't ask me to remove it.")
    return restored


def _contact_email(event, current, said, revert) -> None:
    new, old = event.contact_email, current.contact_email if current else None
    if not new or new == old:
        return
    if not _EMAIL.match(new) or new.lower() not in said.lower():
        event.contact_email = old
        revert("I didn't change the contact email.", "What email should guests use to reach you?", "email", "contact")


def _capacity(event, current, said, revert) -> None:
    new, old = event.registration.capacity, current.registration.capacity if current else None
    if new is None or new == old:
        return
    stated = re.search(rf"(?<![\d.,]){new}(?![\d])", said.replace(",", "")) is not None
    if new <= 0 or not stated:
        event.registration.capacity = old
        revert("I didn't set a capacity.", "How many guests can attend? Registration has no limit until you say.",
               "capacity", "limit", "guests can")


def _times(event, current, message, said, today, notes, asks, revert) -> None:
    source = message if current else said
    if current is None:
        if not _DATE_CUE.search(said):
            notes.append("You didn't give a date, so the start date is a placeholder.")
            asks.append("What date does the event start?")
        if not _TIME_CUE.search(said):
            notes.append("You didn't give a start time, so the time is a placeholder.")
            asks.append("What time does it start?")
    else:
        cues = (bool(_DATE_CUE.search(source)), bool(_TIME_CUE.search(source)), bool(_RELATIVE_CUE.search(source)))
        date_ok, time_ok, rel_ok = cues
        pairs = [("the event", current, event)]
        known = {s.id: s for s in current.sessions}
        pairs += [(s.title, known[s.id], s) for s in event.sessions if s.id in known]
        for label, old, new in pairs:
            changed = (old.starts_at, old.ends_at) != (new.starts_at, new.ends_at)
            if not changed:
                continue
            day_moved = new.starts_at[:10] != old.starts_at[:10] or new.ends_at[:10] != old.ends_at[:10]
            time_moved = new.starts_at[11:] != old.starts_at[11:] or new.ends_at[11:] != old.ends_at[11:]
            if (day_moved and not (date_ok or rel_ok)) or (time_moved and not (time_ok or rel_ok)):
                new.starts_at, new.ends_at = old.starts_at, old.ends_at
                words = ("start time", "starts", "ends", "end time") if old is current else (label,)
                revert(f"I left the time of {label} as it was, because I wasn't sure what you meant.",
                       f"What date and time should {label} have now?", *words)
        old_deadline = current.registration.deadline
        deadline = event.registration.deadline
        if deadline != old_deadline and deadline and not (date_ok or time_ok or rel_ok):
            event.registration.deadline = old_deadline
            revert("I left the registration deadline as it was.", "When should registration close?", "deadline")

    start = event.starts_at
    if (current is None or start != current.starts_at) and start[:10] < today:
        notes.append(f"The start date ({start[:10]}) is before today ({today}).")
        asks.append("The date looks like it is in the past. Which date did you mean?")
    deadline = event.registration.deadline
    if deadline and deadline > event.starts_at and (current is None or deadline != current.registration.deadline):
        notes.append("The registration deadline is after the event starts.")
        asks.append("Should registration close before the event starts?")
    outside = [s.title for s in event.sessions if s.starts_at < event.starts_at or s.ends_at > event.ends_at]
    if outside and (current is None or event.starts_at != current.starts_at or event.ends_at != current.ends_at
                    or [s.model_dump() for s in event.sessions] != [s.model_dump() for s in current.sessions]):
        names = ", ".join(outside[:3])
        notes.append(f"{names} now falls outside the event's start and end time.")
        asks.append(f"Should the event hours change to include {names}, or should {names} move?")


def _places(event, current, said, revert) -> None:
    known = {loc.id: loc for loc in current.locations} if current else {}
    for loc in event.locations:
        prev = known.get(loc.id)
        old = prev or Location(id=loc.id, name=loc.name, address="", entrance="", accessibility=[], indoor=loc.indoor)
        if loc.entrance and loc.entrance != old.entrance and not is_grounded(loc.entrance, said):
            loc.entrance = old.entrance
            revert(f"I didn't set an entrance for {loc.name}.", f"Which entrance should guests use at {loc.name}?",
                   "entrance")
        if loc.address and loc.address != old.address and not is_grounded(loc.address, said):
            loc.address = old.address
            revert(f"I didn't set an address for {loc.name}.", f"What is the address of {loc.name}?", "address")
        added = [a for a in loc.accessibility if a not in old.accessibility]
        unsupported = [a for a in added if not _access_supported(a, said)]
        if unsupported:
            loc.accessibility = [a for a in loc.accessibility if a not in unsupported]
            revert(f"I left out accessibility details for {loc.name} that you didn't mention.",
                   f"What step-free access, seating or quiet space does {loc.name} have?", "accessib", "step-free")
        if prev is not None and loc.indoor != prev.indoor and not _INDOOR_CUE.search(said):
            loc.indoor = prev.indoor
            revert(f"I didn't change whether {loc.name} is indoors.", f"Is {loc.name} indoors or outdoors?", "indoor", "outdoor")


def _guest_notes(event, current, said, revert) -> None:
    """Notes guests read ("parking is free") are facts: a new one must come from the organizer's words."""
    old = current.guest_notes if current else []
    unsupported = [n for n in event.guest_notes if n not in old and not is_grounded(n, said)]
    if unsupported:
        event.guest_notes = [n for n in event.guest_notes if n not in unsupported]
        revert("I didn't add guest notes with details you haven't given me.",
               "What exactly should the guest note say (for example parking location, or step-free access)?",
               *unsupported)


def _access_supported(item: str, said: str) -> bool:
    if is_grounded(item, said):
        return True
    said_words = set(_tokens(said))
    return any(t in _ACCESS_WORDS and t in said_words for t in _tokens(item))


def _people_and_zone(event, current, said, revert) -> None:
    host, zone = event.host_name, event.timezone
    if current is None:
        if host and not is_grounded(host, said):
            event.host_name = ""
            revert("I left the host name blank.", "Who is hosting the event?", host)
        return
    if host != current.host_name and not is_grounded(host, said):
        event.host_name = current.host_name
        revert("I didn't change the host.", "Who should be listed as the host?", "host")
    if zone != current.timezone and not any(part.lower() in said.lower() for part in re.split(r"[/_]", zone)):
        event.timezone = current.timezone
        revert("I kept the time zone.", "Which time zone are the times in?", "time zone", "timezone")


def _bare_hours(message: str, notes: list[str], asks: list[str]) -> None:
    if _DAY_HALF.search(message):
        return
    for match in _BARE_HOUR.finditer(message):
        hour = int(match.group(1))
        if 1 <= hour <= 12:
            shown = f"{hour}:{match.group(2)}" if match.group(2) else str(hour)
            notes.append(f'"{shown}" could be morning or evening, so please confirm.')
            asks.append(f"Did you mean {shown} AM or {shown} PM?")
            return
