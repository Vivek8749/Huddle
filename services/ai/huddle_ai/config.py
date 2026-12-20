"""Runtime settings for the AI service, read once from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache


@dataclass(frozen=True)
class Settings:
    # "gemini" calls the Google Gemini API; "ollama" uses the local model. "bedrock" calls Amazon Bedrock;
    # "stub" returns deterministic offline answers
    # (used for tests and for local development without spending AWS credits).
    provider: str
    # Any Bedrock model or inference-profile ID. IDs starting with "anthropic."
    # go through the Anthropic SDK's Bedrock client; everything else (Amazon Nova,
    # gpt-oss, Llama, Qwen, Mistral...) goes through the Bedrock Converse API.
    model_id: str
    region: str
    max_output_tokens: int
    temperature: float
    # How many times to ask the model to fix output that fails validation.
    repair_attempts: int
    # Gemini only. repr=False keeps the key out of logs and tracebacks.
    api_key: str = field(default="", repr=False)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    provider = os.getenv("AI_PROVIDER", "stub").strip().lower()
    if provider == "ollama":
        model_id = os.getenv("OLLAMA_MODEL", "qwen3.5:4b")
    elif provider == "gemini":
        model_id = os.getenv("GEMINI_MODEL") or "gemini-3.8-flash"
    else:
        model_id = os.getenv("BEDROCK_MODEL_ID", "us.amazon.nova-2-lite-v1:0")
    # Gemini "thinking" tokens count against the output limit, so it gets more headroom by default.
    default_tokens = "8192" if provider == "gemini" else "4000"
    return Settings(
        provider=provider,
        model_id=model_id.strip(),
        region=os.getenv("BEDROCK_REGION", os.getenv("AWS_REGION", "us-east-1")).strip(),
        max_output_tokens=int(os.getenv("AI_MAX_OUTPUT_TOKENS", default_tokens)),
        temperature=float(os.getenv("AI_TEMPERATURE", "0.3")),
        repair_attempts=int(os.getenv("AI_REPAIR_ATTEMPTS", "1")),
        api_key=(os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip() if provider == "gemini" else "",
    )
