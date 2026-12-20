"""Turn a Pydantic model into a self-contained JSON Schema for tool definitions.

Bedrock Converse tool schemas are passed to many different models; several of them
handle `$ref`/`$defs` poorly, so every reference is inlined.
"""

from __future__ import annotations

import copy
from typing import Any

from pydantic import BaseModel


def inline_schema(model: type[BaseModel]) -> dict[str, Any]:
    schema = model.model_json_schema(by_alias=True)
    defs = schema.pop("$defs", {})

    def resolve(node: Any) -> Any:
        if isinstance(node, list):
            return [resolve(v) for v in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            name = node["$ref"].rsplit("/", 1)[-1]
            resolved = resolve(copy.deepcopy(defs[name]))
            extras = {k: resolve(v) for k, v in node.items() if k not in ("$ref", "title")}
            return {**resolved, **extras}
        out: dict[str, Any] = {}
        for key, value in node.items():
            if key == "title":  # schema annotation, not a property: drop to save tokens
                continue
            if key == "properties" and isinstance(value, dict):
                # keys here are field names (one of them may literally be "title")
                out[key] = {prop: resolve(sub) for prop, sub in value.items()}
            else:
                out[key] = resolve(value)
        return out

    return resolve(schema)


# Keywords Gemini ignores or may reject. Output size limits are enforced by Pydantic after the answer arrives.
_GEMINI_DROP = {"default", "examples", "pattern", "minLength", "maxLength", "$defs", "$schema"}


def gemini_schema(model: type[BaseModel]) -> dict[str, Any]:
    """`inline_schema` without keywords the Gemini API does not need (`default`, length limits, patterns)."""

    def clean(node: Any) -> Any:
        if isinstance(node, list):
            return [clean(v) for v in node]
        if not isinstance(node, dict):
            return node
        out: dict[str, Any] = {}
        for key, value in node.items():
            if key == "properties" and isinstance(value, dict):
                out[key] = {prop: clean(sub) for prop, sub in value.items()}  # field names are never dropped
            elif key not in _GEMINI_DROP:
                out[key] = clean(value)
        return out

    return clean(inline_schema(model))
