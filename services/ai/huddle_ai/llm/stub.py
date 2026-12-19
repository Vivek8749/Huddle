"""Deterministic offline provider (AI_PROVIDER=stub).

Used by tests and for local development without AWS credentials, so building the
app does not spend Bedrock credits. It understands just enough of the demo script
(create the winter festival, move a performance indoors) to exercise every screen.
Replies are prefixed with "[offline]" so nobody mistakes them for model output.
"""

from __future__ import annotations

import json
import re
from datetime import date
from functools import lru_cache
from pathlib import Path

from ..schemas import (
    AltText,
    AskRequest,
    AskResult,
    AssistResult,
    BriefRequest,
    BriefResult,
    ChatTurn,
    DesignBlock,
    DesignRequest,
    DesignResult,
    EventDetails,
    InvitationResult,
    StaffInstruction,
)
from .base import T

_SAMPLE_PATHS = [
    Path(__file__).resolve().parent.parent / "data" / "sample_event.json",  # inside a deployment bundle
    Path(__file__).resolve().parents[4] / "fixtures" / "winter-festival.event.json",  # in the repository
]


@lru_cache(maxsize=1)
def sample_event() -> EventDetails:
    for path in _SAMPLE_PATHS:
        if path.exists():
            return EventDetails.model_validate(json.loads(path.read_text()))
    raise FileNotFoundError("sample event fixture not found")


class StubLLM:
    name = "stub"

    def generate(
        self, *, task: str, system: str, turns: list[ChatTurn], output: type[T], context: dict | None = None
    ) -> T:
        handler = {"assist": self._assist, "brief": self._brief, "invitation": self._invitation, "ask": self._ask,
                   "design": self._design}[task]
        result = handler(context or {})
        return output.model_validate(result.dump())

    # ── skills ───────────────────────────────────────────────────────────────

    def _assist(self, context: dict) -> AssistResult:
        message: str = context["message"].lower()
        current: EventDetails | None = context.get("event")
        if current is None:
            return AssistResult(
                reply="[offline] Here's a first draft of your festival page. Check the schedule and venues on the right.",
                event=sample_event(),
                change_summary=["Created the event draft with 4 sessions and 3 locations"],
                follow_ups=["Should registration close at noon on the day?", "Is there a rain-or-cold backup venue?"],
            )

        if re.search(r"\b(indoor|indoors|inside|move|moved|shift)\b", message):
            event = current.model_copy(deep=True)
            indoor = next((loc for loc in event.locations if loc.indoor), None)
            if indoor is None:
                return AssistResult(
                    reply="[offline] There's no indoor location yet. Tell me which hall to use.",
                    event=None, change_summary=[], follow_ups=["Which indoor hall should we use?"],
                )
            session = _pick_session(event, message)
            if session is None:
                return AssistResult(
                    reply="[offline] Every session is already indoors.", event=None, change_summary=[], follow_ups=[]
                )
            old = next(loc.name for loc in event.locations if loc.id == session.location_id)
            session.location_id = indoor.id
            return AssistResult(
                reply=f"[offline] Done. {session.title} now happens at {indoor.name}. Review the change, then publish the update.",
                event=event,
                change_summary=[f"{session.title}: {old} → {indoor.name}"],
                follow_ups=[],
            )

        return AssistResult(
            reply="[offline] The offline assistant only handles the demo script. Set AI_PROVIDER=bedrock for full answers.",
            event=None, change_summary=[], follow_ups=[],
        )

    def _brief(self, context: dict) -> BriefResult:
        request: BriefRequest = context["request"]
        after = request.after
        locations = {loc.id: loc for loc in after.locations}
        before_sessions = {s.id: s for s in request.before.sessions}
        moved = [s for s in after.sessions if s.id in before_sessions and before_sessions[s.id].location_id != s.location_id]
        if moved:
            session = moved[0]
            place = locations[session.location_id]
            headline = f"{session.title} moves to {place.name}"
            guest = (
                f"{session.title} is now at {place.name} ({place.address}), same time. "
                f"{place.entrance}"
            ).strip()
            access = "; ".join(place.accessibility)
        else:
            headline = f"Update to {after.title}"
            guest = "The event details have changed: " + "; ".join(request.changes[:3]) + "."
            access = ""
        staff = [
            StaffInstruction(
                role=group.role,
                instruction=f"Read the update: {headline}. Redirect anyone heading to the old location and confirm when done.",
            )
            for group in request.audience.staff
        ]
        return BriefResult(headline=headline, guest_message=guest, accessibility_note=access,
                           staff_instructions=staff, critical=bool(moved))

    def _invitation(self, context: dict) -> InvitationResult:
        event: EventDetails = context["event"]
        day = date.fromisoformat(event.starts_at[:10])
        return InvitationResult(
            headline=event.title[:60],
            message=f"{event.tagline} Join us on {day:%A} {day.day} {day:%B} and bring a friend.".strip(),
            palette=event.invitation.palette,
        )

    def _ask(self, context: dict) -> AskResult:
        request: AskRequest = context["request"]
        question = request.question.lower()
        words = set(re.findall(r"[a-z]{4,}", question))
        contact = (request.organization.contact_email if request.organization else None) or next(
            (e.details.contact_email for e in request.events if e.details.contact_email), None
        )
        suggestions = ["Where do I enter?", "Is there step-free access?", "How do I register?"]

        def reply(text: str, slugs: list[str], answered: bool = True) -> AskResult:
            return AskResult(answer=f"[offline] {text}", answered=answered, event_slugs=slugs, suggestions=suggestions)

        if not request.events:
            return reply("There are no published events here yet.", [], answered=False)

        # A specific session or event named in the question.
        for ctx in request.events:
            places = {loc.id: loc for loc in ctx.details.locations}
            for session in ctx.details.sessions:
                if words & set(re.findall(r"[a-z]{4,}", session.title.lower())):
                    place = places[session.location_id]
                    text = f"{session.title} is at {session.starts_at[11:]} at {place.name}. {place.entrance}".strip()
                    if ctx.last_update and session.title.split(":")[0] in ctx.last_update.headline:
                        text = f"Updated: {text}"
                    return reply(text, [ctx.slug])
        if request.scope == "organization":
            matched = [c for c in request.events if words & set(re.findall(r"[a-z]{4,}", c.details.title.lower()))]
            if not matched:
                listing = "; ".join(f"{c.details.title} on {c.details.starts_at[:10]}" for c in request.events[:5])
                return reply(f"Coming up: {listing}.", [c.slug for c in request.events[:5]])
            ctx = matched[0]
        else:
            ctx = request.events[0]

        details = ctx.details
        if re.search(r"access|wheelchair|step|ramp|lift|quiet|disab", question):
            notes = [f"{loc.name}: {', '.join(loc.accessibility)}" for loc in details.locations if loc.accessibility]
            if notes:
                return reply("Accessibility: " + "; ".join(notes) + ".", [ctx.slug])
            return reply("The organizer hasn't listed accessibility details yet." + (f" Email {contact}." if contact else ""),
                         [ctx.slug], answered=False)
        if re.search(r"chang|update|moved|still", question) and ctx.last_update:
            return reply(f"Latest update: {ctx.last_update.headline}. {ctx.last_update.guest_message}", [ctx.slug])
        if re.search(r"where|venue|entrance|enter|reach|place|location", question):
            text = " ".join(f"{loc.name}: {loc.entrance or loc.address}." for loc in details.locations)
            return reply(text, [ctx.slug])
        if re.search(r"regist|ticket|seat|spot|sign up", question):
            status = "Registration is open" if ctx.registration_open else "Registration is closed"
            left = f", {ctx.places_left} places left" if ctx.places_left is not None else ""
            return reply(f"{status}{left}. Use the Register form on the event page.", [ctx.slug])
        if re.search(r"when|time|start|end|date", question):
            return reply(f"{details.title} runs {details.starts_at.replace('T', ' ')} to {details.ends_at[11:]}.", [ctx.slug])
        return reply("I couldn't find that in the event details." + (f" You can email {contact}." if contact else ""),
                     [], answered=False)

    def _design(self, context: dict) -> DesignResult:
        request: DesignRequest = context["request"]
        event = request.event
        words = f"{event.title} {event.tagline} {event.description} {request.style}".lower()
        theme = "classic"
        for pattern, candidate in [
            (r"conference|summit|meetup|talk|workshop|hackathon", "summit"),
            (r"festival|fair|carnival|party|fest", "poster"),
            (r"wedding|gala|dinner|exhibition|reception", "editorial"),
            (r"concert|dj|gig|rave|band|night", "night"),
        ]:
            if re.search(pattern, words):
                theme = candidate
                break
        accent = {"frost": "#2563eb", "ember": "#ea580c", "pine": "#16a34a", "aurora": "#7c3aed"}[event.invitation.palette]
        landscape = [m for m in request.media if m.width > m.height]
        hero = (landscape or request.media or [None])[0]
        prompts: list[DesignBlock] = []
        if event.sessions:
            s0 = sorted(event.sessions, key=lambda s: s.starts_at)[min(2, len(event.sessions) - 1)]
            prompts.append(DesignBlock(type="prompt", label="Don't miss", text=f"{s0.title} at {s0.starts_at[11:]}."))
        if event.locations and event.locations[0].entrance:
            prompts.append(DesignBlock(type="prompt", label="Getting there", text=event.locations[0].entrance))
        if event.guest_notes:
            prompts.append(DesignBlock(type="prompt", label="Bring along", text=event.guest_notes[0]))
        rest = [m for m in request.media if hero is None or m.id != hero.id]
        blocks: list[DesignBlock] = []
        for i, media in enumerate(rest):
            blocks.append(DesignBlock(type="media", media_id=media.id))
            if i < len(prompts):
                blocks.append(prompts[i])
        blocks += prompts[len(rest):]
        return DesignResult(
            reply=f"[offline] I went with the {theme} theme and an accent from your palette.",
            theme=theme, accent=accent, hero_media_id=hero.id if hero else None, blocks=blocks,
            alt_texts=[AltText(media_id=m.id, alt_text=f"Photo from {event.title}") for m in request.media],
        )


def _pick_session(event: EventDetails, message: str):
    outdoor_ids = {loc.id for loc in event.locations if not loc.indoor}
    candidates = [s for s in event.sessions if s.location_id in outdoor_ids]
    words = set(re.findall(r"[a-z]{4,}", message))
    for session in candidates:
        if words & set(re.findall(r"[a-z]{4,}", session.title.lower())):
            return session
    return candidates[0] if candidates else None
