"""Create or edit the event draft from one organizer chat message."""

from __future__ import annotations

import json

from ..llm import StructuredLLM
from .edit import EDIT_SYSTEM, EditPlan, LocalDraft
from ..grounding import enforce_venue_grounding, organizer_text
from ..guards import apply_guards
from ..prompts import ASSIST_SYSTEM
from ..schemas import AssistRequest, AssistResult, ChatTurn

# Only recent turns are sent: the current event JSON already captures earlier decisions,
# and a short history keeps every call cheap.
MAX_HISTORY_TURNS = 8


def assist(llm: StructuredLLM, request: AssistRequest) -> AssistResult:
    current = (
        json.dumps(request.event.dump(), ensure_ascii=False, indent=1)
        if request.event
        else "none yet: this message starts a new event"
    )
    status = "published (guests can see it)" if request.is_published else "draft (not visible to guests yet)"
    latest = (
        f"Today's date: {request.today}\n"
        f"Event status: {status}\n"
        f"<current_event>\n{current}\n</current_event>\n"
        f"<organizer_message>\n{request.message}\n</organizer_message>"
    )
    turns = [*request.history[-MAX_HISTORY_TURNS:], ChatTurn(role="user", text=latest)]
    local = getattr(llm, "name", "").startswith("ollama:")
    if request.event and local:
        plan = llm.generate(task="edit", system=EDIT_SYSTEM, turns=turns, output=EditPlan,
                            context={"event": request.event, "message": request.message})
        result = AssistResult(reply=plan.reply, event=plan.draft, change_summary=[],
                              follow_ups=plan.follow_ups[:3])
    else:
        result = llm.generate(
            task="assist",
            system=ASSIST_SYSTEM,
            turns=turns,
            output=LocalDraft if local else AssistResult,
            context={"message": request.message, "event": request.event},
        )
    # Venues come from the organizer, never from the model: check before anything is saved.
    # (The offline stub returns a fixed sample event on purpose, so it is exempt.)
    if getattr(llm, "name", "") != "stub":
        said = organizer_text(request.message, request.history, request.event)
        asked = list(result.follow_ups)
        result = enforce_venue_grounding(result, request.event, said)
        venue_asks = [q for q in result.follow_ups if q not in asked]
        # Dates, times, capacity, contact, entrance, accessibility: nothing new unless the organizer said it.
        previous = next((t.text for t in reversed(request.history) if t.role == "user"), "")
        result = apply_guards(result, request.event, request.message, said, request.today, previous)
        # Guests can't go anywhere without a venue, so that question stays first.
        result.follow_ups = list(dict.fromkeys([*venue_asks, *result.follow_ups]))[:3]
    if request.event is None and result.event is None:
        # A first message must produce a draft; anything else is a model mistake.
        result.follow_ups = result.follow_ups or ["What's the event called, and when and where is it?"]
    return result
