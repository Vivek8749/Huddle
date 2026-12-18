"""Transport-independent entry point: `handle(action, payload)` → response dict.

Both the Lambda handler (production) and the FastAPI dev server call this, so the
two never drift apart.
"""

from __future__ import annotations

import logging
from typing import Any, Callable

from pydantic import BaseModel, ValidationError

from . import skills
from .llm import LLMError, StructuredLLM, get_llm
from .llm.base import describe_error
from .schemas import AskRequest, AssistRequest, BriefRequest, DesignRequest, InvitationRequest

log = logging.getLogger(__name__)

_ACTIONS: dict[str, tuple[type[BaseModel], Callable[[StructuredLLM, Any], BaseModel]]] = {
    "assist": (AssistRequest, skills.assist),
    "brief": (BriefRequest, skills.brief),
    "invitation": (InvitationRequest, skills.invitation),
    "ask": (AskRequest, skills.ask),
    "design": (DesignRequest, skills.design),
}


def handle(action: str, payload: Any, llm: StructuredLLM | None = None) -> dict[str, Any]:
    if action not in _ACTIONS:
        return _error("unknown_action", f"Unknown action '{action}'", status=404)
    request_model, skill = _ACTIONS[action]
    try:
        request = request_model.model_validate(payload)
    except ValidationError as exc:
        return _error("bad_request", describe_error(exc, limit=1000), status=400)

    model = llm or get_llm()
    try:
        result = skill(model, request)
    except LLMError as exc:
        log.warning("action=%s failed code=%s: %s", action, exc.code, exc)
        status = 503 if exc.retryable else 502
        return _error(exc.code, str(exc), status=status, retryable=exc.retryable)
    return {"ok": True, "status": 200, "data": result.model_dump(by_alias=True, mode="json"), "model": model.name}


def _error(code: str, message: str, *, status: int, retryable: bool = False) -> dict[str, Any]:
    return {"ok": False, "status": status, "error": {"code": code, "message": message, "retryable": retryable}}
