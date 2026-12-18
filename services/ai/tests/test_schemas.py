import pytest
from pydantic import ValidationError

from huddle_ai.llm.json_schema import inline_schema
from huddle_ai.schemas import AssistResult, EventDetails


def test_fixture_round_trips_in_camel_case(festival_json, festival):
    assert festival.dump() == festival_json


def test_unknown_location_is_rejected(festival_json):
    festival_json["sessions"][0]["locationId"] = "nowhere"
    with pytest.raises(ValidationError, match="unknown locationId 'nowhere'"):
        EventDetails.model_validate(festival_json)


def test_bad_time_format_is_rejected(festival_json):
    festival_json["sessions"][0]["startsAt"] = "7pm"
    with pytest.raises(ValidationError, match="YYYY-MM-DDTHH:MM"):
        EventDetails.model_validate(festival_json)


def test_inline_schema_has_no_refs_and_keeps_title_property():
    schema = inline_schema(AssistResult)
    text = str(schema)
    assert "$ref" not in text and "$defs" not in text
    event_schema = next(s for s in schema["properties"]["event"]["anyOf"] if s.get("type") == "object")
    assert "title" in event_schema["properties"]  # the field, not the annotation
    assert "locationId" in event_schema["properties"]["sessions"]["items"]["properties"]
