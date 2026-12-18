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
