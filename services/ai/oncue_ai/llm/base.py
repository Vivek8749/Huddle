"""Provider-neutral interface: ask a model for output that validates against a schema."""

from __future__ import annotations

from typing import Protocol, TypeVar

from pydantic import BaseModel, ValidationError

from ..schemas import ChatTurn

T = TypeVar("T", bound=BaseModel)


class LLMError(RuntimeError):
    """The model could not produce a usable answer (refusal, bad output, service error)."""

    def __init__(self, message: str, *, code: str = "llm_error", retryable: bool = False):
        super().__init__(message)
        self.code = code
        self.retryable = retryable


class StructuredLLM(Protocol):
    name: str

    def generate(
        self,
        *,
        task: str,
        system: str,
        turns: list[ChatTurn],
        output: type[T],
        context: dict | None = None,
    ) -> T:
        """Return `output` parsed and validated from the model's answer.

        `task` names the calling skill (assist, brief, invitation) and is used for
        logging. `context` carries the parsed request; real models ignore it (they
        read the prompt), the offline stub uses it instead of parsing prompts.
        """
        ...


def normalise_turns(turns: list[ChatTurn]) -> list[ChatTurn]:
    """Merge consecutive same-role turns and make sure the list starts with a user turn.

    Both Bedrock APIs require alternating roles that begin with the user.
    """
    merged: list[ChatTurn] = []
    for turn in turns:
        text = turn.text.strip()
        if not text:
            continue
        if merged and merged[-1].role == turn.role:
            previous = merged[-1]
            merged[-1] = ChatTurn(role=turn.role, text=f"{previous.text}\n\n{text}", images=[*previous.images, *turn.images])
        else:
            merged.append(ChatTurn(role=turn.role, text=text, images=list(turn.images)))
    while merged and merged[0].role != "user":
        merged.pop(0)
    if not merged or merged[-1].role != "user":
        raise LLMError("conversation must end with a user turn", code="bad_request")
    return merged


def describe_error(exc: Exception | None, limit: int = 600) -> str:
    """Compact, model-readable description of a validation error."""
    if exc is None:
        return "no answer"
    if isinstance(exc, ValidationError):
        parts = [f"{'.'.join(str(p) for p in e['loc']) or 'root'}: {e['msg']}" for e in exc.errors()[:8]]
        text = "; ".join(parts)
    else:
        text = str(exc)
    return text[:limit]
