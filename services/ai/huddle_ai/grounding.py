"""Keeps the model from inventing places.

Guests act on the venue, so a venue name must come from the organizer. The prompt asks the
model to copy it; this module checks that it did. Like the change diff, it is code: a weak
model answer can make a draft incomplete, but it cannot put a made-up venue in front of guests.
"""

from __future__ import annotations

import re

from .schemas import AssistResult, EventDetails, Location

TBA_ID = "venue-to-be-confirmed"
TBA_NAME = "Venue to be confirmed"

_WORD = re.compile(r"[^\W_]+")
# Words that say what kind of place it is, not which place. Matching only on these proves nothing.
_FILLER = {"the", "a", "an", "of", "and", "at", "in", "on", "to", "for", "our", "my"}
_GENERIC = {
    "hall", "room", "stage", "center", "centre", "main", "building", "block", "campus", "indoor",
    "outdoor", "venue", "auditorium", "ground", "grounds", "open", "air", "park", "lawn", "street",
    "road", "backup", "new", "old", "floor", "area", "field", "court", "lounge",
}


def _tokens(text: str) -> list[str]:
    return [t for t in _WORD.findall(text.lower()) if t not in _FILLER]


def is_grounded(name: str, source_text: str) -> bool:
    """True if a place name plausibly comes from what the organizer wrote.

    Half or more of the name's words must appear in the organizer's text, and the match must
    include a distinctive word (or at least two words), so "a hall" does not justify "Grand Hall".
    Abbreviations are fine: "Hall B" justifies "Student Center Hall B".
    """
    name_tokens = _tokens(name)
    if not name_tokens:
        return False
    said = set(_tokens(source_text))
    matched = [t for t in name_tokens if t in said]
    if len(matched) * 2 < len(name_tokens):
        return False
    return len(matched) >= 2 or any(t not in _GENERIC for t in matched)


def organizer_text(message: str, history: list, current: EventDetails | None = None) -> str:
    """Everything the organizer has provided: this message, earlier messages, and the event so far.

    The event so far counts because its venue may have come from the create form rather than
    from chat, and the organizer has seen and accepted it.
    """
    parts = [turn.text for turn in history if turn.role == "user"]
    if current is not None:
        parts += [current.title, current.description, current.host_name]
        for loc in current.locations:
            parts += [loc.name, loc.address, loc.entrance]
    parts.append(message)
    return "\n".join(p for p in parts if p)


def enforce_venue_grounding(result: AssistResult, current: EventDetails | None, said: str) -> AssistResult:
    """Replace any *new* venue the organizer never mentioned with a visible placeholder.

    Existing locations are trusted (the organizer or an earlier check already accepted them).
    Sessions that pointed at an invented venue move to a single "Venue to be confirmed" entry,
    and the organizer is asked for the real one.
    """
    event = result.event
    if event is None:
        return result
    known = {loc.id: loc for loc in current.locations} if current else {}
    for index, loc in enumerate(event.locations):
        previous = known.get(loc.id)
        if previous and loc.name != previous.name and not is_grounded(loc.name, said):
            event.locations[index] = previous.model_copy(deep=True)
            result.reply = f'I kept "{previous.name}". Please confirm the new venue name.'
            result.change_summary = []
    invented = [loc for loc in event.locations if loc.id not in known and not is_grounded(loc.name, said)]
    if not invented:
        return result

    invented_ids = {loc.id for loc in invented}
    placeholder = next((loc for loc in event.locations if loc.id == TBA_ID), None)
    if placeholder is None:
        placeholder = Location(id=TBA_ID, name=TBA_NAME, address="", entrance="", accessibility=[], indoor=False)
    event.locations = [loc for loc in event.locations if loc.id not in invented_ids and loc.id != TBA_ID]
    event.locations.append(placeholder)

    moved: list[str] = []
    for session in event.sessions:
        if session.location_id in invented_ids:
            session.location_id = TBA_ID
            moved.append(session.title)

    # Don't let the reply or the change list repeat the made-up name.
    for loc in invented:
        result.reply = result.reply.replace(loc.name, TBA_NAME)
        result.change_summary = [line.replace(loc.name, TBA_NAME) for line in result.change_summary]

    what = ", ".join(moved[:3]) if moved else "the event"
    result.reply = f"{result.reply} I didn't have a venue for {what}, so I left it as \"{TBA_NAME}\"."
    question = f"Where will {what} take place? Give me the venue name, and the entrance if there is one."
    result.follow_ups = [question, *[q for q in result.follow_ups if q != question]][:3]
    return result
