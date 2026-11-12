"""A coding-agent CLI connection (Claude Code, Codex) answering in the chat."""

import asyncio
import json
import sys
import time

import pytest
from sqlmodel import Session
from test_chat import chat as chat  # noqa: PLC0414
from test_chat import events, thread

from backend.core.errors import ServiceError
from backend.features.chat import cli_chat
from backend.features.chat.connections import enabled_models, resolve
from backend.features.users.models import User

CODEX_LOGIN = {
    "auth_mode": "chatgpt",
    "tokens": {"access_token": "a-secret", "refresh_token": "r-secret"},
}

# Stands in for `claude`: asks for a tool on the first turn, then answers once it has the result.
FAKE_CLAUDE = """
import json, sys, time
prompt = sys.stdin.read()
open(sys.argv[0] + ".prompt", "w", encoding="utf-8").write(prompt)

def out(data):
    print(json.dumps(data), flush=True)

def delta(text):
    out({"type": "stream_event", "event": {"type": "content_block_delta",
         "delta": {"type": "text_delta", "text": text}}})

if "[Result of the tool search_mcp_tools]" in prompt:
    delta("Found ")
    delta("nothing.")
    out({"type": "result", "is_error": False,
         "usage": {"input_tokens": 5, "output_tokens": 3, "cache_read_input_tokens": 2}})
else:
    delta("Let me look. ")
    block = {"type": "tool_use", "name": "mcp__cpg_chat__search_mcp_tools", "input": {"query": "deals"}}
    out({"type": "assistant", "message": {"content": [block]}})
    out({"type": "stream_event", "event": {"type": "message_delta",
         "usage": {"input_tokens": 7, "output_tokens": 4, "cache_read_input_tokens": 1}}})
    out({"type": "stream_event", "event": {"type": "message_stop"}})
    time.sleep(60)  # the chat has to stop this process itself
"""


def stream_of(*lines):
    reader = asyncio.StreamReader()
    for line in lines:
        reader.feed_data((json.dumps(line) + "\n").encode())
    reader.feed_eof()
    return reader


def collect(parser, *lines):
    async def go():
        return [event async for event in parser(stream_of(*lines))]

    return asyncio.run(go())


def test_claude_stream_json_gives_text_then_a_tool_or_the_result():
    delta = {
        "type": "stream_event",
        "event": {
            "type": "content_block_delta",
            "delta": {"type": "text_delta", "text": "Hi"},
        },
    }
    result = {
        "type": "result",
        "usage": {
            "input_tokens": 4,
            "cache_creation_input_tokens": 6,
            "cache_read_input_tokens": 9,
            "output_tokens": 2,
        },
    }
    done = collect(cli_chat.claude_events, delta, result)
    assert done == [
        {"type": "delta", "text": "Hi"},
        {
            "type": "end",
            "usage": {"input_tokens": 10, "output_tokens": 2, "cached_tokens": 9},
        },
    ]
    block = {
        "type": "tool_use",
        "name": "mcp__cpg_chat__call_mcp_tool",
        "input": {"server": "zoho", "tool": "t", "arguments": {}},
    }
    stop = {"type": "stream_event", "event": {"type": "message_stop"}}
    tool = collect(
        cli_chat.claude_events,
        {"type": "assistant", "message": {"content": [block]}},
        stop,
        {"type": "result", "usage": {}},  # never reached: the chat stops at the tool
    )
    assert [(e["type"], e["name"], e["arguments"]["tool"]) for e in tool] == [
        ("tool", "call_mcp_tool", "t")
    ]
    with pytest.raises(ServiceError) as failed:
        collect(
            cli_chat.claude_events,
            {"type": "result", "is_error": True, "result": "Not logged in"},
        )
    assert failed.value.status_code == 502 and "Not logged in" in failed.value.detail
    with pytest.raises(ServiceError):
        collect(cli_chat.claude_events)


def test_codex_json_events_give_whole_messages_then_a_tool_or_the_end():
    message = {
        "type": "item.completed",
        "item": {"type": "agent_message", "text": "One"},
    }
    second = {
        "type": "item.completed",
        "item": {"type": "agent_message", "text": "Two"},
    }
    end = {
        "type": "turn.completed",
        "usage": {"input_tokens": 100, "cached_input_tokens": 80, "output_tokens": 7},
    }
    assert collect(cli_chat.codex_events, message, second, end) == [
        {"type": "delta", "text": "One"},
        {"type": "delta", "text": "\n\nTwo"},
        {
            "type": "end",
            "usage": {"input_tokens": 20, "output_tokens": 7, "cached_tokens": 80},
        },
    ]
    call = {
        "type": "item.started",
        "item": {
            "type": "mcp_tool_call",
            "server": "cpg_chat",
            "tool": "search_mcp_tools",
            "arguments": {"query": "deals"},
        },
    }
    tool = collect(cli_chat.codex_events, message, call, end)
    assert tool[-1]["name"] == "search_mcp_tools"
    assert tool[-1]["arguments"] == {"query": "deals"}
    with pytest.raises(ServiceError) as failed:
        collect(
            cli_chat.codex_events,
            {"type": "error", "message": "Reconnecting... 1/5"},
            {"type": "turn.failed", "error": {"message": "401 Unauthorized"}},
        )
    assert "401" in failed.value.detail


def test_a_cli_connection_is_a_chat_model_and_never_hands_out_its_login(chat):
    app, client = chat
    made = client.post(
        "/api/chat/providers",
        json={
            "name": "Team Codex",
            "kind": "cli_codex",
            "models": ["gpt-6-luna", "gpt-5.6-terra"],
            "default_model": "gpt-6-luna",
            "shared": True,
            "is_default": True,
            "auth_file": json.dumps(CODEX_LOGIN),
        },
    )
    assert made.status_code == 201, made.text
    value = made.json()["id"] + "::gpt-6-luna"
    config = client.get("/api/chat/config").json()
    options = {o["value"]: o for o in config["model_options"]}
    assert options[value]["kind"] == "cli_codex" and options[value]["ready"]
    assert config["default_model"] == value
    with Session(app.state.engine) as session:
        admin = session.query(User).first()
        resolved = resolve(session, app.state.settings, admin, value)
        assert resolved == {
            "kind": "cli_codex",
            "model": "gpt-6-luna",
            "base_url": "cli",
            "key": "",
            "connection_id": made.json()["id"],
        }
        # Where only an API model works, the CLI connection is left out.
        _, api_only = enabled_models(session, admin, include_cli=False)
        assert value not in {o["value"] for o in api_only}
    # Without its login file, the connection is listed but not ready, and cannot answer.
    client.put(
        f"/api/chat/providers/{made.json()['id']}",
        json={
            "name": "Team Codex",
            "kind": "cli_codex",
            "models": ["gpt-6-luna"],
            "default_model": "gpt-6-luna",
            "shared": True,
            "clear_key": True,
        },
    )
    with Session(app.state.engine) as session:
        with pytest.raises(ServiceError) as empty:
            resolve(session, app.state.settings, admin, value)
        assert empty.value.status_code == 503


def test_the_chat_runs_a_cli_turn_by_turn_and_keeps_its_tool_boundary(
    chat, tmp_path, monkeypatch
):
    _app, client = chat
    script = tmp_path / "fake_claude.py"
    script.write_text(FAKE_CLAUDE)
    command = [sys.executable, str(script)]
    seen = {}

    def build(name, workdir, model, system, prompt, tools):
        seen.update(name=name, model=model, system=system, tools=tools)
        return command, prompt

    monkeypatch.setattr(cli_chat, "build", build)
    made = client.post(
        "/api/chat/providers",
        json={
            "name": "Team Claude",
            "kind": "cli_claude",
            "models": ["sonnet"],
            "default_model": "sonnet",
            "shared": True,
            "auth_file": json.dumps(
                {"claudeAiOauth": {"accessToken": "a", "refreshToken": "r"}}
            ),
        },
    ).json()
    model = made["id"] + "::sonnet"
    tid = thread(client, model)
    started = time.monotonic()
    response = client.post(
        f"/api/chat/threads/{tid}/messages",
        json={"text": "Find the deals tools", "attachments": [], "model": model},
    )
    parts = events(response)
    kinds = [p["type"] for p in parts]
    # Text streamed, the tool call went through the chat's gateway, then the next turn answered.
    assert kinds[0] == "start" and "discovery" in kinds and kinds[-1] == "done"
    assert "".join(p.get("text", "") for p in parts if p["type"] == "delta") == (
        "Let me look. Found nothing."
    )
    # The first CLI process was stopped at the tool call instead of waiting for its 60 s sleep.
    assert time.monotonic() - started < 40
    assert seen["name"] == "claude" and seen["model"] == "sonnet" and seen["tools"]
    assert "search_mcp_tools" in seen["system"]
    prompt = (tmp_path / "fake_claude.py.prompt").read_text(encoding="utf-8")
    assert "[User]\nFind the deals tools" in prompt
    assert "[Assistant called the tool search_mcp_tools]" in prompt
    assert "[Result of the tool search_mcp_tools]" in prompt
    saved = client.get(f"/api/chat/threads/{tid}").json()
    assert saved["messages"][-1]["content"] == "Let me look. Found nothing."
    # Another turn on the same thread keeps the earlier exchange in the transcript.
    again = client.post(
        f"/api/chat/threads/{tid}/messages",
        json={"text": "Thanks, and again?", "attachments": [], "model": model},
    )
    assert events(again)[-1]["type"] == "done"
    prompt = (tmp_path / "fake_claude.py.prompt").read_text(encoding="utf-8")
    assert "Found nothing." in prompt and "Thanks, and again?" in prompt


def test_a_cli_that_fails_or_hangs_ends_the_response_with_an_error(
    chat, tmp_path, monkeypatch
):
    _app, client = chat
    script = tmp_path / "broken.py"
    script.write_text(
        "import json, sys\n"
        "sys.stdin.read()\n"
        "print(json.dumps({'type': 'result', 'is_error': True, 'result': 'Not logged in'}))\n"
    )
    monkeypatch.setattr(
        cli_chat,
        "build",
        lambda name, workdir, model, system, prompt, tools: (
            [sys.executable, str(script)],
            prompt,
        ),
    )
    made = client.post(
        "/api/chat/providers",
        json={
            "name": "Team Claude",
            "kind": "cli_claude",
            "models": ["sonnet"],
            "default_model": "sonnet",
            "shared": True,
            "auth_file": json.dumps(
                {"claudeAiOauth": {"accessToken": "a", "refreshToken": "r"}}
            ),
        },
    ).json()
    model = made["id"] + "::sonnet"
    tid = thread(client, model)
    parts = events(
        client.post(
            f"/api/chat/threads/{tid}/messages",
            json={"text": "Hello", "attachments": [], "model": model},
        )
    )
    assert parts[-1]["type"] == "error" and "Not logged in" in parts[-1]["message"]
    # A hung CLI is stopped at the time limit.
    hang = tmp_path / "hang.py"
    hang.write_text("import sys, time\nsys.stdin.read()\ntime.sleep(60)\n")
    monkeypatch.setenv("CHAT_CLI_SECONDS", "30")
    monkeypatch.setattr(cli_chat, "seconds", lambda: 1)
    monkeypatch.setattr(
        cli_chat,
        "build",
        lambda name, workdir, model, system, prompt, tools: (
            [sys.executable, str(hang)],
            prompt,
        ),
    )
    started = time.monotonic()
    parts = events(
        client.post(
            f"/api/chat/threads/{tid}/messages",
            json={"text": "Again", "attachments": [], "model": model},
        )
    )
    assert "too long" in parts[-1]["message"] and time.monotonic() - started < 30


def test_the_memory_of_a_long_conversation_is_written_by_the_cli(
    chat, tmp_path, monkeypatch
):
    app, client = chat
    script = tmp_path / "summary.py"
    script.write_text(
        "import json, sys\n"
        "prompt = sys.stdin.read()\n"
        "open(sys.argv[0] + '.prompt', 'w', encoding='utf-8').write(prompt)\n"
        "print(json.dumps({'type': 'stream_event', 'event': {'type': 'content_block_delta',"
        " 'delta': {'type': 'text_delta', 'text': 'Goal: deals.'}}}))\n"
        "print(json.dumps({'type': 'result', 'usage': {'input_tokens': 3, 'output_tokens': 2}}))\n"
    )
    seen = {}

    def build(name, workdir, model, system, prompt, tools):
        seen["tools"] = tools
        return [sys.executable, str(script)], prompt

    monkeypatch.setattr(cli_chat, "build", build)
    made = client.post(
        "/api/chat/providers",
        json={
            "name": "Team Claude",
            "kind": "cli_claude",
            "models": ["sonnet"],
            "default_model": "sonnet",
            "shared": True,
            "auth_file": json.dumps(
                {"claudeAiOauth": {"accessToken": "a", "refreshToken": "r"}}
            ),
        },
    ).json()
    config = {"kind": "cli_claude", "model": "sonnet", "connection_id": made["id"]}
    context = [
        {"role": "user", "content": "Find the deals"},
        {
            "type": "message",
            "role": "assistant",
            "content": [{"type": "output_text", "text": "Looking."}],
        },
    ]
    text, usage = asyncio.run(
        cli_chat.summarize(
            config,
            context,
            "Earlier: none.",
            "owner",
            app.state.settings,
            app.state.engine,
            "m",
        )
    )
    assert text == "Goal: deals." and usage["output_tokens"] == 2
    assert seen["tools"] is False  # a summary needs no tool at all
    prompt = (tmp_path / "summary.py.prompt").read_text(encoding="utf-8")
    assert "Earlier: none." in prompt and "[User]\nFind the deals" in prompt
