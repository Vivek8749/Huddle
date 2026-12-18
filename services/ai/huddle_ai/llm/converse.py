"""Amazon Bedrock Converse API provider.

Works with any Bedrock text model that supports tool use: Amazon Nova (default,
billed by AWS directly, so promotional credits apply), and open-weight models such
as gpt-oss, Llama, Qwen or Mistral. Structured output is obtained by giving the
model a single tool whose input schema is the answer schema.
"""

from __future__ import annotations

import base64
import json
import logging
from typing import Any

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from pydantic import ValidationError

from ..config import Settings
from ..schemas import ChatTurn
from .base import LLMError, T, normalise_turns
from .base import describe_error as _short
from .json_schema import inline_schema

log = logging.getLogger(__name__)

TOOL_NAME = "submit_answer"


class ConverseLLM:
    def __init__(self, settings: Settings, client: Any | None = None):
        self.name = f"bedrock-converse:{settings.model_id}"
        self._settings = settings
        self._client = client or boto3.client(
            "bedrock-runtime",
            region_name=settings.region,
            config=Config(retries={"max_attempts": 3, "mode": "adaptive"}, read_timeout=60),
        )
        # Some open-weight models reject toolChoice; remember after the first refusal.
        self._tool_choice_supported = True

    def generate(
        self, *, task: str, system: str, turns: list[ChatTurn], output: type[T], context: dict | None = None
    ) -> T:
        tool_config: dict[str, Any] = {
            "tools": [
                {
                    "toolSpec": {
                        "name": TOOL_NAME,
                        "description": "Submit your complete final answer. Call this exactly once.",
                        "inputSchema": {"json": inline_schema(output)},
                    }
                }
            ]
        }
        messages: list[dict[str, Any]] = [{"role": t.role, "content": _content(t)} for t in normalise_turns(turns)]
        last_error: Exception | None = None

        for attempt in range(1 + self._settings.repair_attempts):
            response = self._converse(system, messages, tool_config)
            usage = response.get("usage", {})
            log.info(
                "converse task=%s attempt=%d model=%s in=%s out=%s",
                task, attempt, self._settings.model_id, usage.get("inputTokens"), usage.get("outputTokens"),
            )
            stop = response.get("stopReason")
            if stop == "max_tokens":
                raise LLMError("The answer was too long and got cut off. Try a smaller change.", code="truncated")
            if stop in ("guardrail_intervened", "content_filtered"):
                raise LLMError("The model declined this request.", code="refused")

            content = response["output"]["message"]["content"]
            tool_use = next((block["toolUse"] for block in content if "toolUse" in block), None)
            raw = tool_use["input"] if tool_use else _json_from_text(content)
            try:
                return output.model_validate(raw)
            except ValidationError as exc:
                last_error = exc
                log.warning("converse task=%s attempt=%d invalid output: %s", task, attempt, _short(exc))
                feedback = (
                    f"Your answer failed validation: {_short(exc)}. "
                    f"Call {TOOL_NAME} again with the corrected, complete answer."
                )
                messages.append({"role": "assistant", "content": content})
                if tool_use:
                    messages.append({"role": "user", "content": [{"toolResult": {
                        "toolUseId": tool_use["toolUseId"],
                        "status": "error",
                        "content": [{"text": feedback}],
                    }}]})
                else:
                    messages.append({"role": "user", "content": [{"text": feedback}]})

        raise LLMError(f"The model's answer was not valid: {_short(last_error)}", code="invalid_output")

    def _converse(self, system: str, messages: list[dict], tool_config: dict) -> dict:
        request: dict[str, Any] = {
            "modelId": self._settings.model_id,
            "system": [{"text": system}],
            "messages": messages,
            "inferenceConfig": {
                "maxTokens": self._settings.max_output_tokens,
                "temperature": self._settings.temperature,
            },
            "toolConfig": dict(tool_config),
        }
        if self._tool_choice_supported:
            request["toolConfig"]["toolChoice"] = {"any": {}}
        try:
            return self._client.converse(**request)
        except ClientError as exc:
            err = exc.response.get("Error", {})
            code, message = err.get("Code", ""), err.get("Message", "")
            if code == "ValidationException" and "toolChoice" in message and self._tool_choice_supported:
                log.info("model %s does not support toolChoice; retrying without it", self._settings.model_id)
                self._tool_choice_supported = False
                return self._converse(system, messages, tool_config)
            if code in ("ThrottlingException", "ServiceUnavailableException", "ModelNotReadyException"):
                raise LLMError("The AI model is busy. Try again in a moment.", code="throttled", retryable=True) from exc
            if code in ("AccessDeniedException", "UnrecognizedClientException"):
                raise LLMError(
                    f"No access to Bedrock model {self._settings.model_id}. Check IAM permissions and model access.",
                    code="model_access",
                ) from exc
            raise LLMError(f"Bedrock error {code}: {message}", code="upstream") from exc
        except BotoCoreError as exc:
            raise LLMError(f"Could not reach Bedrock: {exc}", code="upstream", retryable=True) from exc


def _content(turn: ChatTurn) -> list[dict[str, Any]]:
    """Text, preceded by any images (each introduced by its label so the model can refer to it)."""
    blocks: list[dict[str, Any]] = []
    for image in turn.images:
        blocks.append({"text": image.label})
        blocks.append({"image": {"format": image.format, "source": {"bytes": base64.b64decode(image.data)}}})
    blocks.append({"text": turn.text})
    return blocks


def _json_from_text(content: list[dict]) -> Any:
    """Fallback for models that answer in text instead of calling the tool."""
    text = "".join(block.get("text", "") for block in content)
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        return json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        return None

