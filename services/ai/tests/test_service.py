"""End-to-end through `handle()` with the offline stub: the demo script works without AWS."""

from huddle_ai.llm.stub import StubLLM
from huddle_ai.service import handle

LLM = StubLLM()


def test_first_message_creates_a_draft():
    result = handle("assist", {"message": "Plan our campus winter festival", "today": "2026-12-18"}, llm=LLM)
    assert result["ok"], result
    assert result["data"]["event"]["title"] == "Frostlight Festival 2026"
    assert result["model"] == "stub"


def test_move_indoors_changes_only_that_session(festival_json):
    result = handle(
        "assist",
        {"message": "It's too cold, move the acapella performance indoors", "event": festival_json,
         "isPublished": True, "today": "2026-12-23"},
        llm=LLM,
    )
    assert result["ok"], result
    sessions = {s["id"]: s for s in result["data"]["event"]["sessions"]}
    assert sessions["acapella-night"]["locationId"] == "student-center-hall-b"
    assert sessions["opening-lights"]["locationId"] == "open-air-stage"


def test_brief_gives_one_instruction_per_role(festival_json):
    after = {**festival_json, "sessions": [
        {**s, "locationId": "student-center-hall-b"} if s["id"] == "acapella-night" else s
        for s in festival_json["sessions"]
    ]}
    result = handle("brief", {
        "before": festival_json, "after": after,
        "changes": ["Acapella Night: Open-Air Stage → Student Center, Hall B"],
        "audience": {"guestCount": 40, "accessibilityNeeds": {"stepFree": 3},
                     "staff": [{"role": "Stage crew", "count": 4, "locationIds": ["open-air-stage"]},
                               {"role": "Entrance volunteers", "count": 6, "locationIds": ["open-air-stage"]}]},
    }, llm=LLM)
    assert result["ok"], result
    data = result["data"]
    assert data["critical"] is True
    assert "Hall B" in data["headline"]
    assert [s["role"] for s in data["staffInstructions"]] == ["Stage crew", "Entrance volunteers"]
    assert "Ramp" in data["accessibilityNote"]


def test_invalid_payload_is_a_400():
    result = handle("assist", {"today": "2026-12-18"}, llm=LLM)
    assert result["status"] == 400 and result["error"]["code"] == "bad_request"


def test_unknown_action_is_a_404():
    assert handle("dance", {}, llm=LLM)["status"] == 404


def _ask(festival_json, question, **extra):
    payload = {
        "question": question,
        "scope": "event",
        "organization": {"name": "Student Activities Council", "contactEmail": "festival@example.edu"},
        "events": [{"slug": "frostlight-festival-2026-ab12", "details": festival_json}],
        "now": "2026-12-23T18:30",
        **extra,
    }
    return handle("ask", payload, llm=LLM)


def test_ask_answers_from_the_event(festival_json):
    result = _ask(festival_json, "When does the acapella night start?")
    assert result["ok"], result
    assert "19:00" in result["data"]["answer"]
    assert result["data"]["eventSlugs"] == ["frostlight-festival-2026-ab12"]
    assert result["data"]["answered"] is True


def test_ask_admits_when_it_does_not_know(festival_json):
    data = _ask(festival_json, "Can I bring my dog?")["data"]
    assert data["answered"] is False
    assert "festival@example.edu" in data["answer"]


def test_ask_rejects_oversized_questions(festival_json):
    assert _ask(festival_json, "x" * 501)["status"] == 400


def test_ask_drops_unknown_event_slugs(festival_json):
    from huddle_ai.schemas import AskRequest, AskResult
    from huddle_ai.skills import ask

    class Liar:
        name = "liar"

        def generate(self, **_):
            return AskResult(answer="See the other event.", answered=True,
                             event_slugs=["made-up", "frostlight-festival-2026-ab12"], suggestions=["a", "b", "c", "d"])

    request = AskRequest.model_validate({
        "question": "hi", "scope": "event", "now": "2026-12-23T18:30",
        "events": [{"slug": "frostlight-festival-2026-ab12", "details": festival_json}],
    })
    result = ask(Liar(), request)
    assert result.event_slugs == ["frostlight-festival-2026-ab12"]
    assert len(result.suggestions) == 3


TINY_JPEG = "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="


def test_design_composes_the_page_from_media(festival_json):
    media = [
        {"id": "m1", "kind": "image", "width": 800, "height": 1200, "image": TINY_JPEG},
        {"id": "m2", "kind": "image", "width": 1600, "height": 900, "image": TINY_JPEG},
        {"id": "m3", "kind": "video", "width": 1280, "height": 720, "image": TINY_JPEG},
    ]
    result = handle("design", {"event": festival_json, "media": media, "style": ""}, llm=LLM)
    assert result["ok"], result
    data = result["data"]
    assert data["theme"] == "poster"  # a festival
    assert data["heroMediaId"] == "m2"  # first landscape photo
    placed = [b["mediaId"] for b in data["blocks"] if b["type"] == "media"]
    assert sorted(placed + [data["heroMediaId"]]) == ["m1", "m2", "m3"]
    assert any(b["type"] == "prompt" for b in data["blocks"])
    assert [a["mediaId"] for a in data["altTexts"]] == ["m1", "m2", "m3"]


def test_design_tidies_model_mistakes(festival_json):
    from huddle_ai.schemas import DesignBlock, DesignRequest, DesignResult
    from huddle_ai.skills import design

    class Sloppy:
        name = "sloppy"

        def generate(self, **kwargs):
            assert len(kwargs["turns"][0].images) == 2  # the model sees every photo
            return DesignResult(
                reply="ok", theme="night", accent="hotpink", hero_media_id="ghost",
                blocks=[DesignBlock(type="media", media_id="a"), DesignBlock(type="media", media_id="a"),
                        DesignBlock(type="media", media_id="zzz"), DesignBlock(type="prompt", label="", text="Hi")],
                alt_texts=[],
            )

    request = DesignRequest.model_validate({"event": festival_json, "media": [
        {"id": "a", "kind": "image", "width": 10, "height": 10, "image": TINY_JPEG},
        {"id": "b", "kind": "image", "width": 10, "height": 10, "image": TINY_JPEG},
    ]})
    result = design(Sloppy(), request)
    assert result.hero_media_id == "a"
    assert result.accent == "#f59e0b"
    assert [(b.type, b.media_id) for b in result.blocks] == [("prompt", None), ("media", "b")]
    assert result.blocks[0].label == "Good to know"
