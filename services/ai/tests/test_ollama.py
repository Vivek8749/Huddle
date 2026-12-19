import json

import pytest
from pydantic import ValidationError

from huddle_ai.config import Settings
from huddle_ai.llm import build_llm
from huddle_ai.service import handle
from huddle_ai.skills.edit import EditPlan


def model(*responses):
    llm = build_llm(Settings("ollama", "qwen3.5:4b", "", 4000, 0, 1))
    answers = iter(responses)
    llm._chat = lambda messages, schema: json.dumps(next(answers))
    return llm


def plan(*actions):
    return {"actions": [dict(tool=tool, path=path, value=value) for tool, path, value in actions],
            "reply": "Draft updated.", "followUps": []}


def test_edit_and_repair_preserve_unrelated_fields(festival):
    before = festival.dump()
    llm = model(plan(("set", "sessions.missing.title", "Bad")),
                plan(("set", "registration.capacity", "75"), ("append", "guestNotes", "Bring ID")))
    result = handle("assist", {"today": "2026-12-19", "event": before, "message": "Cap at 75. Bring ID."}, llm)
    assert result["ok"]
    expected = festival.dump()
    expected["registration"]["capacity"] = 75
    expected["guestNotes"].append("Bring ID")
    assert result["data"]["event"] == expected
    assert before == festival.dump()


@pytest.mark.parametrize("action", [
    ("set", "published", "true"), ("set", "locations", "[]"),
    ("set", "sessions.acapella-night.id", "new"), ("remove", "locations", "open-air-stage"),
    ("set", "startsAt", "2026-02-31T10:00"), ("set", "endsAt", "2026-12-21T10:00"),
])
def test_invalid_edits_are_atomic(festival, action):
    before = festival.dump()
    with pytest.raises(ValidationError):
        EditPlan.model_validate(plan(("set", "title", "Oops"), action), context={"event": festival})
    assert festival.dump() == before


def test_add_and_move(festival):
    result = EditPlan.model_validate(plan(
        ("add", "locations", '{"id":"garden","name":"Rose Garden"}'),
        ("set", "sessions.acapella-night.locationId", "garden"),
    ), context={"event": festival})
    assert result.draft.locations[-1].name == "Rose Garden"
    assert next(s for s in result.draft.sessions if s.id == "acapella-night").location_id == "garden"


@pytest.mark.parametrize(("quote", "known"), [
    ('startsAt: "2026-12-23T19:00"', True), ('"locations": [{"id":"open-air-stage"}]', True),
    ("startsAt: 2026-12-23T19:00", True), ("Dogs allowed", False), ("", False)
])
def test_guest_requires_published_evidence(festival_json, quote, known):
    llm = model(dict(answer="7 pm", answered=True, eventSlugs=["festival"], suggestions=[], evidence=quote))
    result = handle("ask", {"events": [{"slug": "festival", "details": festival_json}], "scope": "event",
                            "question": "When is acapella?", "now": "2026-12-19T12:00"}, llm)
    assert result["data"]["answered"] is known
    assert "evidence" not in result["data"]


def test_no_invented_session_copy(festival):
    session = dict(id="poetry", title="Poetry Reading: Winter Verses", description="Featuring alumni",
                   startsAt="2026-12-23T18:00", endsAt="2026-12-23T18:30", locationId="open-air-stage")
    result = EditPlan.model_validate(plan(("add", "sessions", json.dumps(session))),
                                    context={"event": festival, "message": "Add Poetry Reading at 6"})
    added = result.draft.sessions[-1]
    assert added.title == "Poetry Reading" and not added.description
