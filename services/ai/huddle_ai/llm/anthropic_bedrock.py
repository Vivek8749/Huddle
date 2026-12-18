"""Claude on Amazon Bedrock via the Anthropic SDK (used when BEDROCK_MODEL_ID starts with 'anthropic.').

Note: Anthropic models on Bedrock are billed through AWS Marketplace, which AWS
promotional credits may not cover. The default provider is Amazon Nova via Converse.
"""

from __future__ import annotations

import logging
from typing import Any

import anthropic
from anthropic import AnthropicBedrockMantle
from pydantic import ValidationError

from ..config import Settings
from ..schemas import ChatTurn
from .base import LLMError, T, normalise_turns
from .base import describe_error as _short

log = logging.getLogger(__name__)


class AnthropicBedrockLLM:
    def __init__(self, settings: Settings, client: Any | None = None):
        self.name = f"anthropic-bedrock:{settings.model_id}"
        self._settings = settings
        self._client = client or AnthropicBedrockMantle(aws_region=settings.region)

    def generate(
        self, *, task: str, system: str, turns: list[ChatTurn], output: type[T], context: dict | None = None
    ) -> T:
        messages: list[dict[str, Any]] = [{"role": t.role, "content": _content(t)} for t in normalise_turns(turns)]
        last_error: Exception | None = None

        for attempt in range(1 + self._settings.repair_attempts):
            try:
                response = self._client.messages.parse(
                    model=self._settings.model_id,
                    max_tokens=self._settings.max_output_tokens,
                    system=system,
                    messages=messages,
                    output_format=output,
                    output_config={"effort": "low"},  # routine edits; keeps token spend down
                )
            except ValidationError as exc:  # schema-valid JSON that fails our integrity checks
                last_error = exc
                log.warning("anthropic task=%s attempt=%d invalid output: %s", task, attempt, _short(exc))
                messages.append({"role": "user", "content": f"That answer failed validation: {_short(exc)}. Send the corrected, complete answer."})
                continue
            except anthropic.RateLimitError as exc:
                raise LLMError("The AI model is busy. Try again in a moment.", code="throttled", retryable=True) from exc
            except (anthropic.AuthenticationError, anthropic.PermissionDeniedError) as exc:
                raise LLMError(f"No access to Bedrock model {self._settings.model_id}.", code="model_access") from exc
            except anthropic.BadRequestError as exc:
                raise LLMError(f"Bedrock rejected the request: {exc.message}", code="upstream") from exc
            except anthropic.APIStatusError as exc:
                raise LLMError(f"Bedrock error {exc.status_code}", code="upstream", retryable=exc.status_code >= 500) from exc
            except anthropic.APIConnectionError as exc:
                raise LLMError("Could not reach Bedrock.", code="upstream", retryable=True) from exc

            log.info(
                "anthropic task=%s attempt=%d model=%s in=%s out=%s",
                task, attempt, self._settings.model_id, response.usage.input_tokens, response.usage.output_tokens,
            )
            if response.stop_reason == "refusal":
                raise LLMError("The model declined this request.", code="refused")
            if response.stop_reason == "max_tokens":
                raise LLMError("The answer was too long and got cut off. Try a smaller change.", code="truncated")
            if response.parsed_output is not None:
                return response.parsed_output
            last_error = None
            messages.append({"role": "user", "content": "Send the complete answer as JSON matching the schema."})

        raise LLMError(f"The model's answer was not valid: {_short(last_error)}", code="invalid_output")


def _content(turn: ChatTurn) -> str | list[dict[str, Any]]:
    if not turn.images:
        return turn.text
    blocks: list[dict[str, Any]] = []
    for image in turn.images:
        blocks.append({"type": "text", "text": image.label})
        blocks.append({"type": "image", "source": {"type": "base64", "media_type": f"image/{image.format}", "data": image.data}})
    blocks.append({"type": "text", "text": turn.text})
    return blocks
