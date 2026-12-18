"""ConverseLLM against a fake bedrock-runtime client: no AWS calls, no cost."""

import copy

import pytest
from botocore.exceptions import ClientError

from huddle_ai.config import Settings
from huddle_ai.llm.base import LLMError
from huddle_ai.llm.converse import ConverseLLM
from huddle_ai.schemas import AssistResult, ChatTurn

SETTINGS = Settings(
    provider="bedrock", model_id="us.amazon.nova-2-lite-v1:0", region="us-east-1",
    max_output_tokens=1000, temperature=0.2, repair_attempts=1,
)


class FakeBedrock:
    def __init__(self, responses):
        self.responses = list(responses)
        self.requests = []

    def converse(self, **request):
        self.requests.append(copy.deepcopy(request))
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def tool_response(payload, stop="tool_use"):
    return {
        "output": {"message": {"role": "assistant", "content": [
            {"toolUse": {"toolUseId": "t1", "name": "submit_answer", "input": payload}}
        ]}},
        "stopReason": stop,
        "usage": {"inputTokens": 10, "outputTokens": 5},
    }


def answer(event):
    return {"reply": "ok", "event": event, "changeSummary": [], "followUps": []}


TURNS = [ChatTurn(role="user", text="make a festival")]


def test_returns_validated_tool_input(festival_json):
    fake = FakeBedrock([tool_response(answer(festival_json))])
    result = ConverseLLM(SETTINGS, client=fake).generate(task="assist", system="s", turns=TURNS, output=AssistResult)
    assert result.event.title == "Frostlight Festival 2026"
    request = fake.requests[0]
    assert request["toolConfig"]["toolChoice"] == {"any": {}}
    assert request["system"] == [{"text": "s"}]


def test_repairs_invalid_output_once(festival_json):
    broken = copy.deepcopy(festival_json)
    broken["sessions"][0]["locationId"] = "nowhere"
    fake = FakeBedrock([tool_response(answer(broken)), tool_response(answer(festival_json))])
    result = ConverseLLM(SETTINGS, client=fake).generate(task="assist", system="s", turns=TURNS, output=AssistResult)
    assert result.event.sessions[0].location_id == "open-air-stage"
    feedback = fake.requests[1]["messages"][-1]["content"][0]["toolResult"]
    assert feedback["status"] == "error" and "nowhere" in feedback["content"][0]["text"]


def test_gives_up_after_repair_budget(festival_json):
    broken = copy.deepcopy(festival_json)
    broken["sessions"][0]["locationId"] = "nowhere"
    fake = FakeBedrock([tool_response(answer(broken)), tool_response(answer(broken))])
    with pytest.raises(LLMError) as err:
        ConverseLLM(SETTINGS, client=fake).generate(task="assist", system="s", turns=TURNS, output=AssistResult)
    assert err.value.code == "invalid_output"


def test_retries_without_tool_choice_when_model_rejects_it(festival_json):
    rejection = ClientError(
        {"Error": {"Code": "ValidationException", "Message": "This model doesn't support the toolChoice field"}},
        "Converse",
    )
    fake = FakeBedrock([rejection, tool_response(answer(festival_json))])
    ConverseLLM(SETTINGS, client=fake).generate(task="assist", system="s", turns=TURNS, output=AssistResult)
    assert "toolChoice" not in fake.requests[1]["toolConfig"]


def test_maps_throttling_to_retryable_error():
    fake = FakeBedrock([ClientError({"Error": {"Code": "ThrottlingException", "Message": "slow down"}}, "Converse")])
    with pytest.raises(LLMError) as err:
        ConverseLLM(SETTINGS, client=fake).generate(task="assist", system="s", turns=TURNS, output=AssistResult)
    assert err.value.code == "throttled" and err.value.retryable


def test_truncated_answer_is_an_error(festival_json):
    fake = FakeBedrock([tool_response(answer(festival_json), stop="max_tokens")])
    with pytest.raises(LLMError) as err:
        ConverseLLM(SETTINGS, client=fake).generate(task="assist", system="s", turns=TURNS, output=AssistResult)
    assert err.value.code == "truncated"


def test_images_are_sent_as_converse_image_blocks():
    import base64

    from huddle_ai.llm.converse import _content
    from huddle_ai.schemas import ChatTurn, ImagePart

    data = base64.b64encode(b"\xff\xd8fake").decode()
    blocks = _content(ChatTurn(role="user", text="Design it", images=[ImagePart(label="Media m1:", data=data)]))
    assert blocks == [
        {"text": "Media m1:"},
        {"image": {"format": "jpeg", "source": {"bytes": b"\xff\xd8fake"}}},
        {"text": "Design it"},
    ]
