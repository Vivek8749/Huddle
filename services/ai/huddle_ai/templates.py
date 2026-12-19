"""The catalogue of page looks the AI can choose from.

One file (fixtures/templates.json) is the single source of truth for every template: its id,
name, what it is good for, and the one-line hint the AI designer reads. The AI prompt, the
schema's allowed values and the offline stub all come from it, so adding a look is a data
change here plus a renderer in the web app, not edits in four places.

`kind` is the seam for future sources of looks. Today every entry is "builtin" (a hand-built
React template). A custom-token look or a Canva-backed look would be another kind, with its own
renderer, while reusing the same catalogue, prompt and validation.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Iterable

_PATHS = [
    Path(__file__).resolve().parent / "data" / "templates.json",  # inside a deployment bundle
    Path(__file__).resolve().parents[3] / "fixtures" / "templates.json",  # in the repository
]


@dataclass(frozen=True)
class Template:
    id: str
    kind: str
    name: str
    description: str
    best_for: str
    ai_hint: str
    keywords: tuple[str, ...]
    priority: int


@lru_cache(maxsize=1)
def load_templates() -> tuple[Template, ...]:
    for path in _PATHS:
        if path.exists():
            raw = json.loads(path.read_text())
            templates = tuple(
                Template(
                    id=t["id"], kind=t.get("kind", "builtin"), name=t["name"], description=t["description"],
                    best_for=t["bestFor"], ai_hint=t["aiHint"], keywords=tuple(t.get("keywords", [])),
                    priority=int(t.get("priority", 100)),
                )
                for t in raw
            )
            ids = [t.id for t in templates]
            if not templates or len(set(ids)) != len(ids):
                raise ValueError("templates.json must list at least one template, with unique ids")
            return templates
    raise FileNotFoundError("templates.json not found")


def template_ids() -> tuple[str, ...]:
    return tuple(t.id for t in load_templates())


DEFAULT_TEMPLATE = "classic"


def template_menu(templates: Iterable[Template]) -> str:
    """The `- "id": hint` lines the AI designer chooses between."""
    return "\n".join(f'- "{t.id}": {t.ai_hint}' for t in templates)


def pick_by_keywords(text: str, templates: Iterable[Template] | None = None) -> str:
    """Offline stand-in for the AI's choice: the first template whose keywords appear in the text."""
    lowered = text.lower()
    for t in sorted(templates if templates is not None else load_templates(), key=lambda t: t.priority):
        if any(word in lowered for word in t.keywords):
            return t.id
    return DEFAULT_TEMPLATE
