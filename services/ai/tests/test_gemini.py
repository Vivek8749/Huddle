import json
from http.client import IncompleteRead

import pytest

from huddle_ai.config import Settings
from huddle_ai.llm import build_llm
from huddle_ai.llm.base import LLMError
from huddle_ai.llm.gemini import GeminiLLM
from huddle_ai.schemas import AssistResult, ChatTurn
from huddle_ai.service import handle


def settings(key="test-key"):
    return Settings("gemini", "gemini-test", "", 4000, 0.3, 1, api_key=key)


def reply(payload, finish="STOP"):
    text = payload if isinstance(payload, str) else json.dumps(payload)
    return 200, {"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": finish}],
                 "usageMetadata": {"promptTokenCount": 1, "candidatesTokenCount": 1}}


def fake(*responses):
    calls = []
    answers = iter(responses)

    def transport(url, headers, body, timeout):
        calls.append((url, headers, body))
        return next(answers)

    return GeminiLLM(settings(), transport), calls


TURNS = [ChatTurn(role="user", text="hi")]


def run(llm, output=AssistResult):
    return llm.generate(task="assist", system="sys", turns=TURNS, output=output)


def answer(event, **extra):
    return {"reply": "Done.", "event": event, "changeSummary": [], "followUps": [], **extra}


def test_factory_builds_gemini():
    assert build_llm(settings()).name == "gemini:gemini-test"


def test_missing_key_is_a_clear_error_not_a_crash():
    with pytest.raises(LLMError) as err:
        run(GeminiLLM(settings(key=""), lambda *a: reply({})))
    assert err.value.code == "not_configured"
    assert handle("ask", {}, GeminiLLM(settings(key=""))) ["error"]["code"] == "bad_request"


def test_request_shape_and_key_in_header_only(festival_json):
    llm, calls = fake(reply(answer(festival_json)))
    result = run(llm)
    url, headers, body = calls[0]
    assert result.event.title == festival_json["title"]
    assert url.endswith("/models/gemini-test:generateContent") and "test-key" not in url
    assert headers["x-goog-api-key"] == "test-key"
    config = body["generationConfig"]
    assert config["responseMimeType"] == "application/json" and config["maxOutputTokens"] == 4000
    assert "temperature" not in config and "$ref" not in json.dumps(config["responseJsonSchema"])
    assert body["systemInstruction"]["parts"][0]["text"] == "sys"
    assert body["contents"] == [{"role": "user", "parts": [{"text": "hi"}]}]


def test_invalid_output_is_repaired_once(festival_json):
    llm, calls = fake(reply({"reply": "x"}), reply(answer(festival_json)))
    assert run(llm).event is not None
    assert len(calls) == 2 and calls[1][2]["contents"][-1]["role"] == "user"
    assert "failed validation" in calls[1][2]["contents"][-1]["parts"][0]["text"]


def test_still_invalid_after_repair_fails_cleanly():
    llm, _ = fake(reply("not json"), reply("still not json"))
    with pytest.raises(LLMError) as err:
        run(llm)
    assert err.value.code == "invalid_output"


def test_json_in_code_fence_is_accepted(festival_json):
    llm, _ = fake(reply("```json\n" + json.dumps(answer(festival_json)) + "\n```"))
    assert run(llm).event is not None


def test_falls_back_to_the_other_schema_spelling(festival_json):
    bad = (400, {"error": {"message": "Unknown name \"responseJsonSchema\": Cannot find field."}})
    llm, calls = fake(bad, reply(answer(festival_json)))
    assert run(llm).event is not None
    assert "responseFormat" in calls[1][2]["generationConfig"]
    assert "responseJsonSchema" not in calls[1][2]["generationConfig"]


@pytest.mark.parametrize(("response", "code"), [
    ((401, {"error": {"message": "bad"}}), "model_access"),
    ((400, {"error": {"message": "API key not valid. Please pass a valid API key."}}), "model_access"),
    ((404, {"error": {"message": "model not found"}}), "model_access"),
    (reply("{}", finish="MAX_TOKENS"), "truncated"),
    (reply("{}", finish="SAFETY"), "refused"),
    ((200, {"promptFeedback": {"blockReason": "SAFETY"}}), "refused"),
    ((200, {"candidates": [{"content": {"parts": []}, "finishReason": "STOP"}]}), "invalid_output"),
])
def test_errors_map_to_codes(response, code):
    llm, _ = fake(response)
    with pytest.raises(LLMError) as err:
        run(llm)
    assert err.value.code == code
    assert "test-key" not in str(err.value)


def test_transient_errors_retry_then_report_busy(monkeypatch):
    monkeypatch.setattr("huddle_ai.llm.gemini.time.sleep", lambda s: None)
    llm, calls = fake(*[(503, {"error": {"message": "overloaded"}})] * 3)
    with pytest.raises(LLMError) as err:
        run(llm)
    assert err.value.retryable and err.value.code == "throttled" and len(calls) == 3


def test_thought_parts_are_ignored(festival_json):
    payload = {"candidates": [{"content": {"parts": [{"text": "thinking...", "thought": True},
                                                      {"text": json.dumps(answer(festival_json))}]},
                               "finishReason": "STOP"}]}
    llm, _ = fake((200, payload))
    assert run(llm).event is not None


def test_images_are_sent_inline():
    from huddle_ai.schemas import ImagePart

    llm, calls = fake(reply({"reply": "x"}), reply({"reply": "x"}))
    turn = ChatTurn(role="user", text="look", images=[ImagePart(label="Media m1:", data="QUJD")])
    with pytest.raises(LLMError):
        llm.generate(task="assist", system="s", turns=[turn], output=AssistResult)
    parts = calls[0][2]["contents"][0]["parts"]
    assert parts[1] == {"inlineData": {"mimeType": "image/jpeg", "data": "QUJD"}}


@pytest.mark.parametrize("body", [b"<html>bad gateway</html>", None])
def test_a_broken_reply_is_a_clear_error_not_a_crash(monkeypatch, body):
    class Response:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *_):
            return None

        def read(self, *_):
            if body is None:
                raise IncompleteRead(b"{")
            return body

    monkeypatch.setattr("huddle_ai.llm.gemini.urlopen", lambda *a, **k: Response())
    with pytest.raises(LLMError) as err:
        run(GeminiLLM(settings()))
    assert err.value.code == "upstream" and err.value.retryable


def test_repair_is_skipped_when_little_time_is_left(monkeypatch):
    # Only 8 s of budget: the first call runs, but a repair round (under REPAIR_MIN_S left) must not start.
    monkeypatch.setattr("huddle_ai.llm.gemini.TOTAL_BUDGET_S", 8.0)
    llm, calls = fake(reply("not json"), reply("never used"))
    with pytest.raises(LLMError) as err:
        run(llm)
    assert err.value.code == "invalid_output"
    assert len(calls) == 1