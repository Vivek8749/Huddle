"""Model providers. `get_llm()` picks one from settings."""

from __future__ import annotations

from functools import lru_cache

from ..config import Settings, get_settings
from .base import LLMError, StructuredLLM

__all__ = ["LLMError", "StructuredLLM", "get_llm", "build_llm"]


def build_llm(settings: Settings) -> StructuredLLM:
    if settings.provider == "ollama":
        from .ollama import OllamaLLM

        return OllamaLLM(settings)
    if settings.provider == "gemini":
        from .gemini import GeminiLLM

        return GeminiLLM(settings)
    if settings.provider == "stub":
        from .stub import StubLLM

        return StubLLM()
    if settings.provider == "bedrock":
        # "anthropic.*" IDs are served by Bedrock's Messages-API endpoint (Anthropic SDK).
        # Everything else, including "us.anthropic.*" profiles, works through Converse.
        if settings.model_id.startswith("anthropic."):
            from .anthropic_bedrock import AnthropicBedrockLLM

            return AnthropicBedrockLLM(settings)
        from .converse import ConverseLLM

        return ConverseLLM(settings)
    raise ValueError(f"Unknown AI_PROVIDER '{settings.provider}' (expected gemini, bedrock, ollama or stub)")


@lru_cache(maxsize=1)
def get_llm() -> StructuredLLM:
    return build_llm(get_settings())
