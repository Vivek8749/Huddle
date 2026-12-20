"""The model must not put a venue the organizer never mentioned in front of guests."""

import copy

from huddle_ai.grounding import TBA_ID, TBA_NAME, is_grounded
from huddle_ai.schemas import AssistResult, EventDetails
from huddle_ai.service import handle


class FakeModel:
    """Stands in for a real model that answers with a canned result."""

    name = "fake"

    def __init__(self, result: AssistResult):
        self.result = result

    def generate(self, *, task, system, turns, output, context=None):
        return copy.deepcopy(self.result)


def _result(event: dict, reply="Drafted.", summary=None) -> AssistResult:
    return AssistResult(reply=reply, event=EventDetails.model_validate(event),
                        change_summary=summary or [], follow_ups=[])


def _with_venue(festival_json, name, loc_id="made-up"):
    event = copy.deepcopy(festival_json)
    event["locations"] = [{"id": loc_id, "name": name, "address": "1 Random Rd", "entrance": "North gate",
                           "accessibility": ["Lift"], "indoor": True}]
    for s in event["sessions"]:
        s["locationId"] = loc_id
    return event


def test_grounding_accepts_what_the_organizer_said():
    assert is_grounded("Student Center Hall B", "Our fest is in Hall B on Friday")
    assert is_grounded("Open-Air Stage", "main event on the open air stage")
    assert is_grounded("Rose Garden", "at the rose garden")


def test_grounding_rejects_invented_places():
    assert not is_grounded("Grand Ballroom", "Our fest is in Hall B on Friday")
    assert not is_grounded("Grand Hall", "we'll book a hall somewhere")  # only a generic word matches
    assert not is_grounded("", "anything")


def test_invented_venue_becomes_a_placeholder_and_a_question(festival_json):
    event = _with_venue(festival_json, "Grand Ballroom")
    out = handle("assist", {"message": "Winter festival on 23 Dec, 4 to 10 PM", "today": "2026-12-18"},
                 llm=FakeModel(_result(event, reply="Drafted at Grand Ballroom.")))
    assert out["ok"], out
    data = out["data"]
    locations = data["event"]["locations"]
    assert [loc["id"] for loc in locations] == [TBA_ID]
    assert locations[0]["name"] == TBA_NAME and locations[0]["address"] == "" and locations[0]["accessibility"] == []
    assert all(s["locationId"] == TBA_ID for s in data["event"]["sessions"])
    assert "Grand Ballroom" not in data["reply"]
    assert "venue" in data["followUps"][0].lower()
    # Facts the organizer did give are untouched.
    assert data["event"]["startsAt"] == event["startsAt"]


def test_the_organizers_venue_is_kept(festival_json):
    event = _with_venue(festival_json, "Rose Garden Lawn", loc_id="rose-garden-lawn")
    out = handle("assist", {"message": "Festival at the Rose Garden Lawn, 23 Dec", "today": "2026-12-18"},
                 llm=FakeModel(_result(event)))
    assert out["data"]["event"]["locations"][0]["name"] == "Rose Garden Lawn"
    assert not any("venue" in q.lower() for q in out["data"]["followUps"])


def test_venue_named_in_an_earlier_message_counts(festival_json):
    event = _with_venue(festival_json, "Rose Garden Lawn", loc_id="rose-garden-lawn")
    history = [{"role": "user", "text": "It's at the Rose Garden Lawn"}, {"role": "assistant", "text": "Noted."}]
    out = handle("assist", {"message": "Make it start at 5", "history": history, "today": "2026-12-18"},
                 llm=FakeModel(_result(event)))
    assert out["data"]["event"]["locations"][0]["name"] == "Rose Garden Lawn"


def test_existing_locations_are_not_touched_by_later_edits(festival_json):
    # The organizer only says "move acapella indoors"; the venues already in the event stay.
    event = copy.deepcopy(festival_json)
    out = handle("assist", {"message": "Move acapella indoors", "event": festival_json, "isPublished": True,
                            "today": "2026-12-23"}, llm=FakeModel(_result(event)))
    assert [l["id"] for l in out["data"]["event"]["locations"]] == [l["id"] for l in festival_json["locations"]]
    assert out["data"]["followUps"] == []


def test_venue_from_the_create_form_counts_as_organizer_text(festival_json):
    # The form saves its venue straight into the event; chat history never saw it.
    form_event = copy.deepcopy(festival_json)
    form_event["locations"] = [{"id": "venue", "name": "Aurous, Bistupur", "address": "", "entrance": "",
                                "accessibility": [], "indoor": False}]
    form_event["sessions"] = []
    after = copy.deepcopy(form_event)
    after["locations"].append({"id": "aurous-bistupur-main-hall", "name": "Aurous Bistupur Main Hall", "address": "",
                               "entrance": "", "accessibility": [], "indoor": True})
    out = handle("assist", {"message": "Add a farewell dinner session in the main hall", "event": form_event,
                            "today": "2026-12-19"}, llm=FakeModel(_result(after)))
    names = [loc["name"] for loc in out["data"]["event"]["locations"]]
    assert "Aurous Bistupur Main Hall" in names and TBA_ID not in [l["id"] for l in out["data"]["event"]["locations"]]
