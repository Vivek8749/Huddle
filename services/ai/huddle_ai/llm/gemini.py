"""Google Gemini provider (AI_PROVIDER=gemini), over the plain REST API.

No SDK: it uses only the standard library, so the Lambda bundle gets no new dependency.
Structured output comes from the API's JSON-schema mode; Pydantic then validates the answer,
and one repair round asks the model to fix anything that fails validation.

Environment:
    GEMINI_API_KEY        required (GOOGLE_API_KEY also works). Never logged, never in the URL.
    GEMINI_MODEL          default gemini-3.8-flash. Any model id from https://ai.google.dev/gemini-api/docs/models
    GEMINI_THINKING_LEVEL optional (minimal|low|medium|high). Only sent when set, because older models reject it.
    AI_TEMPERATURE        optional. Only sent when set: current Gemini models work best at their default.
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
from http.client import HTTPException
from typing import Any, Callable
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from pydantic import ValidationError

from ..config import Settings
from ..schemas import ChatTurn
from .base import LLMError, T, describe_error, normalise_turns
from .json_schema import gemini_schema

log = logging.getLogger(__name__)

ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
# The Lambda is killed at 28 s and API Gateway at 29 s. Stay under that, so the person gets a clear error.
TOTAL_BUDGET_S = 24.0
# A repair round is a whole new model call. Without this much time left it would only time out, so skip it.
REPAIR_MIN_S = 10.0
TRANSIENT = {429, 500, 502, 503, 504}
_BLOCKED = {"SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "RECITATION", "IMAGE_SAFETY"}

# transport(url, headers, body, timeout) -> (http_status, parsed_json_or_text)
Transport = Callable[[str, dict, dict, float], tuple[int, Any]]


def _urllib_transport(url: str, headers: dict, body: dict, timeout: float) -> tuple[int, Any]:
    request = Request(url, data=json.dumps(body).encode(), headers=headers, method="POST")
    try:
        with urlopen(request, timeout=timeout) as response:  # noqa: S310 (fixed https URL)
            return response.status, json.load(response)
    except HTTPError as exc:
        raw = exc.read().decode("utf-8", "replace")
        try:
            return exc.code, json.loads(raw)
        except ValueError:
            return exc.code, raw
    except (URLError, TimeoutError, OSError, HTTPException, ValueError) as exc:  # the last two: a cut-off or non-JSON reply
        cause = getattr(exc, "reason", exc)  # URLError wraps the real error (timeout, SSL, DNS...)
        log.warning("gemini request failed: %s: %s", type(cause).__name__, cause)
        raise LLMError(f"Could not reach the Gemini API ({type(cause).__name__}: {str(cause)[:120]}). Try again in a moment.",
                       code="upstream", retryable=True) from exc


class GeminiLLM:
    def __init__(self, settings: Settings, transport: Transport | None = None):
        self.name = f"gemini:{settings.model_id}"
        self._settings = settings
        self._transport = transport or _urllib_transport
        self._thinking = os.getenv("GEMINI_THINKING_LEVEL", "").strip().lower()
        self._temperature = settings.temperature if os.getenv("AI_TEMPERATURE") else None
        # Two spellings of the schema setting exist in Google's docs; start with the long-standing one.
        self._schema_style = "classic"

    # ── public ───────────────────────────────────────────────────────────────

    def generate(self, *, task: str, system: str, turns: list[ChatTurn], output: type[T],
                 context: dict | None = None) -> T:
        if not self._settings.api_key:
            raise LLMError("The Gemini API key is not set. Set GEMINI_API_KEY (see docs/GEMINI.md).",
                           code="not_configured")
        schema = gemini_schema(output)
        contents = [{"role": "model" if t.role == "assistant" else "user", "parts": _parts(t)}
                    for t in normalise_turns(turns)]
        deadline = time.monotonic() + TOTAL_BUDGET_S
        last_error: Exception | None = None

        for attempt in range(1 + self._settings.repair_attempts):
            if attempt and deadline - time.monotonic() < REPAIR_MIN_S:
                log.warning("gemini task=%s skipping repair: under %.0fs left", task, REPAIR_MIN_S)
                break
            text = self._call(task, system, contents, schema, deadline)
            try:
                return output.model_validate_json(_strip_fences(text), context=context)
            except ValidationError as exc:
                last_error = exc
                log.warning("gemini task=%s attempt=%d invalid output: %s", task, attempt, describe_error(exc))
                contents.append({"role": "model", "parts": [{"text": text}]})
                contents.append({"role": "user", "parts": [{"text": (
                    "Your JSON failed validation: " + describe_error(exc) + ". Return the corrected, complete JSON only."
                )}]})
        raise LLMError("I couldn't validate this response. Try a more specific request.",
                       code="invalid_output") from last_error

    # ── HTTP ─────────────────────────────────────────────────────────────────

    def _body(self, system: str, contents: list, schema: dict) -> dict:
        config: dict[str, Any] = {"maxOutputTokens": self._settings.max_output_tokens}
        if self._schema_style == "classic":
            config["responseMimeType"] = "application/json"
            config["responseJsonSchema"] = schema
        else:
            config["responseFormat"] = {"text": {"mimeType": "APPLICATION_JSON", "schema": schema}}
        if self._temperature is not None:
            config["temperature"] = self._temperature
        if self._thinking:
            config["thinkingConfig"] = {"thinkingLevel": self._thinking}
        return {"systemInstruction": {"parts": [{"text": system}]}, "contents": contents, "generationConfig": config}

    def _call(self, task: str, system: str, contents: list, schema: dict, deadline: float) -> str:
        url = ENDPOINT.format(model=self._settings.model_id)
        headers = {"Content-Type": "application/json", "x-goog-api-key": self._settings.api_key}
        retries = 0
        while True:
            remaining = deadline - time.monotonic()
            if remaining < 3:
                raise LLMError("The AI model took too long. Try again in a moment.", code="timeout", retryable=True)
            started = time.monotonic()
            status, data = self._transport(url, headers, self._body(system, contents, schema), remaining)
            if status == 200:
                return self._read(task, data, time.monotonic() - started)
            message = _error_message(data)
            if status == 400 and self._schema_style == "classic" and re.search(
                    r"responseJsonSchema|response_json_schema|responseMimeType|Unknown name", message, re.I):
                log.info("gemini: switching to the responseFormat schema style")
                self._schema_style = "format"
                continue
            if status in TRANSIENT and retries < 2:
                retries += 1
                time.sleep(min(1.5 * retries, max(0.0, deadline - time.monotonic() - 3)))
                continue
            raise _http_error(status, message, self._settings.model_id)

    def _read(self, task: str, data: Any, elapsed: float = 0.0) -> str:
        if not isinstance(data, dict):
            raise LLMError("Unexpected reply from the Gemini API.", code="upstream", retryable=True)
        usage = data.get("usageMetadata", {})
        log.info("gemini task=%s model=%s in=%s out=%s thoughts=%s took=%.1fs", task, self._settings.model_id,
                 usage.get("promptTokenCount"), usage.get("candidatesTokenCount"),
                 usage.get("thoughtsTokenCount"), elapsed)
        candidates = data.get("candidates") or []
        if not candidates:
            reason = (data.get("promptFeedback") or {}).get("blockReason")
            if reason:
                raise LLMError("The model declined this request.", code="refused")
            raise LLMError("The model returned no answer. Try again.", code="invalid_output", retryable=True)
        candidate = candidates[0]
        finish = candidate.get("finishReason", "")
        if finish == "MAX_TOKENS":
            raise LLMError("The answer was too long and got cut off. Try a smaller change.", code="truncated")
        if finish in _BLOCKED:
            raise LLMError("The model declined this request.", code="refused")
        parts = (candidate.get("content") or {}).get("parts") or []
        text = "".join(p.get("text", "") for p in parts if isinstance(p, dict) and not p.get("thought"))
        if not text.strip():
            raise LLMError("The model returned an empty answer. Try again.", code="invalid_output", retryable=True)
        return text


# ── helpers ──────────────────────────────────────────────────────────────────


def _parts(turn: ChatTurn) -> list[dict[str, Any]]:
    """Images first (each introduced by its label so the model can refer to it), then the text."""
    parts: list[dict[str, Any]] = []
    for image in turn.images:
        parts.append({"text": image.label})
        parts.append({"inlineData": {"mimeType": f"image/{image.format}", "data": image.data}})
    parts.append({"text": turn.text})
    return parts


def _strip_fences(text: str) -> str:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
    return text


def _error_message(data: Any) -> str:
    if isinstance(data, dict):
        err = data.get("error")
        if isinstance(err, dict):
            return str(err.get("message", ""))[:300]
    return str(data)[:300] if data else ""


def _http_error(status: int, message: str, model: str) -> LLMError:
    if status == 429:
        return LLMError("The Gemini quota is used up or the model is busy. Try again in a minute.",
                        code="throttled", retryable=True)
    if status in TRANSIENT:
        return LLMError("The Gemini service is busy. Try again in a moment.", code="throttled", retryable=True)
    if status in (401, 403) or (status == 400 and re.search(r"API key", message, re.I)):
        return LLMError("The Gemini API key was rejected. Check GEMINI_API_KEY and that the key's project has "
                        "the Gemini API enabled.", code="model_access")
    if status == 404:
        return LLMError(f"Gemini model '{model}' was not found. Set GEMINI_MODEL to a current model id.",
                        code="model_access")
    return LLMError(f"Gemini error {status}: {message}", code="upstream")