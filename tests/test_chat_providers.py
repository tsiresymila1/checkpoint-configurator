import asyncio
import json

import httpx2 as httpx
import pytest

from backend.features.chat import provider


def sse(events, done=False):
    body = "".join(
        (
            f"event: {event['type']}\n"
            if "type" in event and not event.get("object")
            else ""
        )
        + "data: "
        + json.dumps(event)
        + "\n\n"
        for event in events
    )
    return body + ("data: [DONE]\n\n" if done else "")


@pytest.mark.parametrize("kind", ["openai_responses", "openai_chat", "anthropic"])
def test_official_sdks_parse_real_stream_wire_formats_and_usage(monkeypatch, kind):
    requests = []
    if kind == "openai_responses":
        message = {
            "id": "msg_1",
            "type": "message",
            "role": "assistant",
            "status": "completed",
            "content": [{"type": "output_text", "text": "Hello", "annotations": []}],
        }
        events = [
            {
                "type": "response.output_text.delta",
                "delta": "Hello",
                "output_index": 0,
                "content_index": 0,
                "item_id": "msg_1",
                "sequence_number": 1,
            },
            {
                "type": "response.completed",
                "sequence_number": 2,
                "response": {
                    "id": "resp_1",
                    "object": "response",
                    "created_at": 1,
                    "model": "test",
                    "status": "completed",
                    "output": [message],
                    "usage": {
                        "input_tokens": 100,
                        "output_tokens": 4,
                        "total_tokens": 104,
                        "input_tokens_details": {"cached_tokens": 50},
                        "output_tokens_details": {"reasoning_tokens": 0},
                    },
                },
            },
        ]
        wire = sse(events)
    elif kind == "openai_chat":
        wire = sse(
            [
                {
                    "id": "c1",
                    "object": "chat.completion.chunk",
                    "created": 1,
                    "model": "test",
                    "choices": [
                        {
                            "index": 0,
                            "delta": {"role": "assistant", "content": "Hello"},
                            "finish_reason": None,
                        }
                    ],
                },
                {
                    "id": "c1",
                    "object": "chat.completion.chunk",
                    "created": 1,
                    "model": "test",
                    "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
                },
                {
                    "id": "c1",
                    "object": "chat.completion.chunk",
                    "created": 1,
                    "model": "test",
                    "choices": [],
                    "usage": {
                        "prompt_tokens": 100,
                        "completion_tokens": 4,
                        "total_tokens": 104,
                        "prompt_tokens_details": {"cached_tokens": 50},
                    },
                },
            ],
            done=True,
        )
    else:
        wire = sse(
            [
                {
                    "type": "message_start",
                    "message": {
                        "id": "m1",
                        "type": "message",
                        "role": "assistant",
                        "content": [],
                        "model": "test",
                        "stop_reason": None,
                        "stop_sequence": None,
                        "usage": {
                            "input_tokens": 50,
                            "output_tokens": 0,
                            "cache_read_input_tokens": 50,
                            "cache_creation_input_tokens": 0,
                        },
                    },
                },
                {
                    "type": "content_block_start",
                    "index": 0,
                    "content_block": {"type": "text", "text": ""},
                },
                {
                    "type": "content_block_delta",
                    "index": 0,
                    "delta": {"type": "text_delta", "text": "Hello"},
                },
                {"type": "content_block_stop", "index": 0},
                {
                    "type": "message_delta",
                    "delta": {"stop_reason": "end_turn", "stop_sequence": None},
                    "usage": {"output_tokens": 4},
                },
                {"type": "message_stop"},
            ]
        )

    def handle(request):
        requests.append(json.loads(request.content))
        return httpx.Response(
            200, headers={"content-type": "text/event-stream"}, content=wire
        )

    transport = httpx.MockTransport(handle)
    original = (
        provider.AnthropicProvider if kind == "anthropic" else provider.OpenAIProvider
    )
    monkeypatch.setattr(
        provider,
        "AnthropicProvider" if kind == "anthropic" else "OpenAIProvider",
        lambda **kwargs: original(
            **kwargs, http_client=httpx.AsyncClient(transport=transport)
        ),
    )

    async def main():
        return [
            event
            async for event in provider.stream(
                {
                    "kind": kind,
                    "model": "test",
                    "base_url": "https://model.example/v1",
                    "key": "private-test-key",
                },
                [
                    {
                        "role": "user",
                        "content": [{"type": "input_text", "text": "Hello"}],
                    }
                ],
                "owner-1",
                None,
                None,
                "test",
            )
        ]

    result = asyncio.run(main())
    assert result[0] == {"type": "delta", "text": "Hello"}
    assert result[-1]["usage"] == {
        "input_tokens": 100,
        "output_tokens": 4,
        "cached_tokens": 50,
    }
    assert result[-1]["items"][0]["message"]["parts"][0]["content"] == "Hello"
    assert requests[0]["model"] == "test"
    assert len(requests[0]["tools"]) == 2
    assert "private-test-key" not in json.dumps(result)
    if kind == "openai_responses":
        assert (
            requests[0]["store"] is False
            and requests[0]["prompt_cache_key"] == "cpg-chat-v1-owner-1"
        )
    if kind == "anthropic":
        assert requests[0]["messages"][-1]["content"][-1]["cache_control"] == {
            "type": "ephemeral",
            "ttl": "5m",
        }


def test_cross_protocol_tool_context_and_reasoning_are_converted_without_leaking_provider_fields():
    context = [
        {"role": "user", "content": [{"type": "input_text", "text": "Get data"}]},
        {
            "type": "reasoning",
            "id": "rs_old",
            "encrypted_content": "private-provider-reasoning",
            "_cpg_model": "old",
        },
        {
            "type": "function_call",
            "id": "fc_old",
            "call_id": "call_1",
            "name": "search_mcp_tools",
            "arguments": '{"query":"Leads"}',
            "_cpg_model": "old",
        },
        {"type": "function_call_output", "call_id": "call_1", "output": "[]"},
    ]
    for kind in ["openai_chat", "anthropic", "openai_responses"]:
        result = provider.history_from_context(
            context, None, None, "owner", kind, "new"
        )
        raw = provider.ModelMessagesTypeAdapter.dump_json(result).decode()
        assert "private-provider-reasoning" not in raw and "_cpg" not in raw
        assert "call_1" in raw and "Leads" in raw
        if kind == "openai_responses":
            assert "fc_old" not in raw


def test_compatible_tool_call_json_fragments_are_assembled_before_execution(
    monkeypatch,
):
    chunks = []
    for value in [
        {
            "tool_calls": [
                {
                    "index": 0,
                    "id": "call_1",
                    "type": "function",
                    "function": {"name": "search_mcp_tools", "arguments": '{"query":'},
                }
            ]
        },
        {"tool_calls": [{"index": 0, "function": {"arguments": '"Leads"}'}}]},
        {},
    ]:
        chunks.append(
            {
                "id": "c",
                "object": "chat.completion.chunk",
                "created": 1,
                "model": "test",
                "choices": [
                    {
                        "index": 0,
                        "delta": value,
                        "finish_reason": "tool_calls" if not value else None,
                    }
                ],
            }
        )
    original = provider.OpenAIProvider
    monkeypatch.setattr(
        provider,
        "OpenAIProvider",
        lambda **kwargs: original(
            **kwargs,
            http_client=httpx.AsyncClient(
                transport=httpx.MockTransport(
                    lambda request: httpx.Response(
                        200,
                        headers={"content-type": "text/event-stream"},
                        content=sse(chunks, True),
                    )
                )
            ),
        ),
    )

    async def main():
        return [
            v
            async for v in provider.stream(
                {
                    "kind": "openai_chat",
                    "model": "test",
                    "base_url": "https://model.example/v1",
                    "key": "test",
                },
                [{"role": "user", "content": "Search"}],
                "u",
                None,
                None,
                "test",
            )
        ]

    result = asyncio.run(main())[-1]
    assert json.loads(result["items"][1]["arguments"]) == {"query": "Leads"}
    assert result["items"][1]["call_id"] == "call_1"


def test_native_deferred_history_roundtrip_does_not_duplicate_tool_calls():
    response = provider.ModelResponse(
        parts=[provider.ToolCallPart("search_mcp_tools", {"query": "Leads"}, "call_1")]
    )
    context = [
        {"role": "user", "content": "Search Leads"},
        {
            "type": "pydantic_response",
            "message": provider.ModelMessagesTypeAdapter.dump_python(
                [response], mode="json"
            )[0],
            "_cpg_model": "model",
        },
        {
            "type": "function_call",
            "call_id": "call_1",
            "name": "search_mcp_tools",
            "arguments": '{"query":"Leads"}',
        },
        {"type": "function_call_output", "call_id": "call_1", "output": "[]"},
    ]
    for key in ["model", "another-provider"]:
        history = provider.history_from_context(
            context, None, None, "owner", "openai_chat", key
        )
        calls = [
            p for m in history for p in m.parts if isinstance(p, provider.ToolCallPart)
        ]
        returns = [
            p
            for m in history
            for p in m.parts
            if isinstance(p, provider.ToolReturnPart)
        ]
        assert len(calls) == len(returns) == 1
        assert calls[0].tool_call_id == returns[0].tool_call_id == "call_1"
        assert returns[0].tool_name == "search_mcp_tools"


def test_xlsx_excerpt_resolves_shared_strings_and_keeps_cell_coordinates():
    import io
    import zipfile

    from backend.features.chat.files import inspect_file

    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as archive:
        archive.writestr(
            "xl/worksheets/sheet1.xml",
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1"><v>42</v></c></row></sheetData></worksheet>',
        )
        archive.writestr(
            "xl/sharedStrings.xml",
            '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Revenue</t></si></sst>',
        )
    _, text = inspect_file("report.xlsx", data.getvalue())
    assert "A1=Revenue\tC1=42" in text


def test_pydantic_agent_creates_tool_free_memory_and_records_usage(monkeypatch):
    from pydantic_ai.models.function import FunctionModel
    from pydantic_ai.usage import RequestUsage

    seen = []

    def respond(messages, info):
        seen.append(messages)
        assert not info.function_tools
        assert not any(
            isinstance(p, (provider.ToolCallPart, provider.ToolReturnPart))
            for m in messages
            for p in m.parts
        )
        return provider.ModelResponse(
            parts=[provider.TextPart("Record 123; request declined.")],
            usage=RequestUsage(input_tokens=50, output_tokens=8),
            finish_reason="stop",
        )

    monkeypatch.setattr(provider, "make_model", lambda config: FunctionModel(respond))
    text, usage = asyncio.run(
        provider.summarize(
            {"kind": "openai_chat", "base_url": "https://model.example/v1"},
            [
                {"role": "user", "content": "Record 123"},
                {
                    "type": "function_call",
                    "name": "call_mcp_tool",
                    "call_id": "call-1",
                    "arguments": '{"id":"123"}',
                },
                {
                    "type": "function_call_output",
                    "call_id": "call-1",
                    "output": '{"denied":true}',
                },
            ],
            "Earlier memory",
            "owner",
            None,
            None,
            "test",
        )
    )
    assert text == "Record 123; request declined."
    assert usage["input_tokens"] == 50 and usage["output_tokens"] == 8
    assert "Earlier memory" in str(seen)
    assert "denied" in str(seen) and "Requested tool" in str(seen)


def test_cache_configuration_is_stable_and_compatible_endpoints_stay_portable():
    official = provider.cache_settings(
        {
            "kind": "openai_chat",
            "base_url": "https://api.openai.com/v1",
            "cache_key": "conversation-1",
        },
        "owner",
    )
    assert official["openai_prompt_cache_key"] == "conversation-1"
    custom = provider.cache_settings(
        {"kind": "openai_chat", "base_url": "https://custom.example/v1"}, "owner"
    )
    assert "openai_prompt_cache_key" not in custom
