"""Answer a guest's question from the published event data (event page or organization portal)."""

from __future__ import annotations

import json

from ..llm import StructuredLLM
from ..prompts import ASK_SYSTEM
from ..schemas import AskRequest, AskResult, ChatTurn

MAX_HISTORY_TURNS = 6
MAX_SUGGESTIONS = 3


def ask(llm: StructuredLLM, request: AskRequest) -> AskResult:
    org = request.organization.dump() if request.organization else None
    events = [
        {
            "slug": e.slug,
            "registrationOpen": e.registration_open,
            "placesLeft": e.places_left,
            "latest_update": e.last_update.dump() if e.last_update else None,
            "event": e.details.dump(),
        }
        for e in request.events
    ]
    latest = (
        f"Page: {'one event' if request.scope == 'event' else 'organization portal (all its events)'}\n"
        f"Current local time: {request.now}\n"
        f"<organization>\n{json.dumps(org, ensure_ascii=False)}\n</organization>\n"
        f"<events>\n{json.dumps(events, ensure_ascii=False)}\n</events>\n"
        f"<question>\n{request.question}\n</question>"
    )
    turns = [*request.history[-MAX_HISTORY_TURNS:], ChatTurn(role="user", text=latest)]
    result = llm.generate(
        task="ask",
        system=ASK_SYSTEM,
        turns=turns,
        output=AskResult,
        context={"request": request},
    )
    known = {e.slug for e in request.events}
    result.event_slugs = [slug for slug in dict.fromkeys(result.event_slugs) if slug in known]
    result.suggestions = [s.strip() for s in result.suggestions if s.strip()][:MAX_SUGGESTIONS]
    return result
