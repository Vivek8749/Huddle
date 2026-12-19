"""The template catalogue drives the AI's choices, so adding a look is a data change."""

import json
from pathlib import Path
from typing import get_args

from huddle_ai.prompts import DESIGN_SYSTEM, build_design_system
from huddle_ai.schemas import Theme
from huddle_ai.templates import Template, load_templates, pick_by_keywords, template_ids, template_menu

REGISTRY = Path(__file__).resolve().parents[3] / "fixtures" / "templates.json"


def test_catalogue_matches_the_file_and_the_schema():
    raw = json.loads(REGISTRY.read_text())
    assert list(template_ids()) == [t["id"] for t in raw]
    assert set(get_args(Theme)) == set(template_ids())


def test_every_template_is_offered_to_the_designer():
    for t in load_templates():
        assert f'"{t.id}"' in DESIGN_SYSTEM
        assert t.ai_hint in DESIGN_SYSTEM
    assert "{templates}" not in DESIGN_SYSTEM


def test_a_new_look_appears_in_the_prompt_without_touching_prompt_code():
    canva_like = Template(id="canva-brand", kind="canva", name="Canva", description="d", best_for="b",
                          ai_hint="a layout imported from the organizer's Canva design.", keywords=(), priority=50)
    prompt = build_design_system([*load_templates(), canva_like])
    assert '- "canva-brand": a layout imported from' in prompt
    assert template_menu([canva_like]).startswith('- "canva-brand"')


def test_offline_stub_choice_is_driven_by_keywords():
    assert pick_by_keywords("Annual developer meetup and workshop") == "summit"
    assert pick_by_keywords("Campus winter festival") == "poster"
    assert pick_by_keywords("Wedding reception") == "editorial"
    assert pick_by_keywords("DJ night") == "night"
    assert pick_by_keywords("Book club") == "classic"
    # Original precedence kept: a "summit" word beats a "festival" word.
    assert pick_by_keywords("Tech summit and festival") == "summit"
