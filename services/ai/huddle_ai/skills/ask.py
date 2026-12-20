"""Answer a guest's question from the published event data (event page or organization portal)."""

from __future__ import annotations

import json
import re

from ..llm import StructuredLLM
from ..prompts import ASK_SYSTEM
from ..schemas import AskRequest, AskResult, ChatTurn

MAX_HISTORY_TURNS = 6
MAX_SUGGESTIONS = 3


class CitedAnswer(AskResult):
    evidence: str


EVIDENCE = """
For answered=true, copy one exact, short supporting quote from the JSON data into evidence.
Use a literal substring, e.g. a venue name, a timestamp, or a registration status field.
If any requested fact is absent, use answered=false and empty evidence. Absence is not a negative answer.
Never use the guest's message or chat history as evidence. Never claim to have contacted anyone.
"""


def _has_evidence(quote: str, source: str) -> bool:
    # Ollama may leave quotes off keys, or close the JSON fragment after the
    # relevant value even when there are more fields in the source object.
    def compact(text: str) -> str:
        return re.sub(r'\s*([,:{}\[\]])\s*', r'\1', text.replace('"', '')).strip()

    snippet = compact(quote).rstrip("}]")
    return bool(re.search(r"\w", snippet)) and snippet in compact(source)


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
    # Small local models and Gemini must quote the published data; an answer without a real quote is not shown.
    local = getattr(llm, "name", "").startswith(("ollama:", "gemini:"))
    result = llm.generate(
        task="ask",
        system=ASK_SYSTEM + (EVIDENCE if local else ""),
        turns=turns,
        output=CitedAnswer if local else AskResult,
        context={"request": request},
    )
    if isinstance(result, CitedAnswer):
        source = json.dumps([org, events], ensure_ascii=False)
        if not result.answered or not _has_evidence(result.evidence, source) or not result.answer.strip():
            return AskResult(answer="I couldn’t confirm that from the published details.", answered=False,
                             event_slugs=[], suggestions=[])
        result = AskResult.model_validate(result.dump())
    known = {e.slug for e in request.events}
    result.event_slugs = [slug for slug in dict.fromkeys(result.event_slugs) if slug in known]
    result.suggestions = [s.strip() for s in result.suggestions if s.strip()][:MAX_SUGGESTIONS]
    return result
