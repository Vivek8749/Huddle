"""Write the e-invitation card copy for an event."""

from __future__ import annotations

import json

from ..llm import StructuredLLM
from ..prompts import INVITATION_SYSTEM
from ..schemas import ChatTurn, InvitationRequest, InvitationResult


def invitation(llm: StructuredLLM, request: InvitationRequest) -> InvitationResult:
    event = request.event
    facts = {
        "title": event.title,
        "tagline": event.tagline,
        "startsAt": event.starts_at,
        "endsAt": event.ends_at,
        "host": event.host_name,
        "description": event.description,
        "mainLocation": event.locations[0].name if event.locations else None,
    }
    prompt = (
        f"<event>\n{json.dumps(facts, ensure_ascii=False)}\n</event>\n"
        f"<tone>{request.tone}</tone>"
    )
    return llm.generate(
        task="invitation",
        system=INVITATION_SYSTEM,
        turns=[ChatTurn(role="user", text=prompt)],
        output=InvitationResult,
        context={"event": event},
    )
