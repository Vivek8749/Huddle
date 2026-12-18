import json
from pathlib import Path

import pytest

from huddle_ai.schemas import EventDetails

FIXTURE = Path(__file__).resolve().parents[3] / "fixtures" / "winter-festival.event.json"


@pytest.fixture
def festival_json() -> dict:
    return json.loads(FIXTURE.read_text())


@pytest.fixture
def festival(festival_json) -> EventDetails:
    return EventDetails.model_validate(festival_json)
