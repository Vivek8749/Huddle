"""Structured chat via local Ollama. Model data stays on the loopback interface."""
from __future__ import annotations

import json
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

from pydantic import ValidationError

from ..config import Settings
from ..schemas import ChatTurn
from .base import LLMError, T, describe_error, normalise_turns
from .json_schema import inline_schema


class OllamaLLM:
    def __init__(self, settings: Settings):
        self.name = f"ollama:{settings.model_id}"
        self.settings = settings

    def generate(self, *, task: str, system: str, turns: list[ChatTurn], output: type[T],
                 context: dict | None = None) -> T:
        schema = inline_schema(output)
        messages = [{"role": "system", "content": system + "\nReturn JSON only. Schema: " +
                     json.dumps(schema, separators=(",", ":"))}]
        for turn in normalise_turns(turns):
            message = {"role": turn.role, "content": turn.text}
            if turn.images:
                message["content"] += "\nImages in order: " + ", ".join(i.label for i in turn.images)
                message["images"] = [i.data for i in turn.images]
            messages.append(message)
        for attempt in range(self.settings.repair_attempts + 1):
            raw = self._chat(messages, schema)
            try:
                return output.model_validate_json(raw, context=context)
            except ValidationError as exc:
                if attempt == self.settings.repair_attempts:
                    raise LLMError("I couldn't validate this response. Try a more specific request.",
                                   code="invalid_output") from exc
                messages.extend([{"role": "assistant", "content": raw},
                                 {"role": "user", "content": "Correct the JSON and try again: " + describe_error(exc)}])
        raise LLMError("No model response.")

    def _chat(self, messages: list, schema: dict) -> str:
        body = {"model": self.settings.model_id, "messages": messages, "format": schema,
                "stream": False, "think": False,
                "options": {"temperature": 0, "num_ctx": 8192, "num_predict": self.settings.max_output_tokens}}
        req = Request("http://127.0.0.1:11434/api/chat", data=json.dumps(body).encode(),
                      headers={"Content-Type": "application/json"})
        try:
            with build_opener(ProxyHandler({})).open(req, timeout=150) as response:
                data = json.load(response)
            if data.get("done_reason") == "length":
                raise LLMError("Response too long. Try a smaller change.", code="truncated")
            return data["message"]["content"]
        except HTTPError as exc:
            if exc.code == 404:
                raise LLMError(f"Install the local model with ollama pull {self.settings.model_id}.") from exc
            raise LLMError(f"Ollama returned HTTP {exc.code}. Check the model and available memory.") from exc
        except (OSError, HTTPException, KeyError, ValueError, TypeError) as exc:
            raise LLMError("Could not get a response from local Ollama. Check ollama serve.",
                           code="upstream", retryable=True) from exc
