"""Runtime settings for the AI service, read once from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache


@dataclass(frozen=True)
class Settings:
    # "ollama" uses the local model. "bedrock" calls Amazon Bedrock; "stub" returns deterministic offline answers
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


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    provider = os.getenv("AI_PROVIDER", "stub").strip().lower()
    return Settings(
        provider=provider,
        model_id=(os.getenv("OLLAMA_MODEL", "qwen3.5:4b") if provider == "ollama"
                  else os.getenv("BEDROCK_MODEL_ID", "us.amazon.nova-2-lite-v1:0")).strip(),
        region=os.getenv("BEDROCK_REGION", os.getenv("AWS_REGION", "us-east-1")).strip(),
        max_output_tokens=int(os.getenv("AI_MAX_OUTPUT_TOKENS", "4000")),
        temperature=float(os.getenv("AI_TEMPERATURE", "0.3")),
        repair_attempts=int(os.getenv("AI_REPAIR_ATTEMPTS", "1")),
    )
