"""One question to a command line connection: the picture goes with it, no tool does, and the answer is checked."""

import asyncio
import base64
import json
import sys
from contextlib import asynccontextmanager
from types import SimpleNamespace

import pytest
from pydantic import BaseModel

from backend.core.errors import ServiceError
from backend.features.chat import cli_chat, one_shot


class Size(BaseModel):
    width: float


FAKE = """
import json, sys, time
sent = sys.stdin.read()
open(sys.argv[0] + ".seen", "w", encoding="utf-8").write(json.dumps([sys.argv[1:], sent]))
if "wait" in sent: time.sleep(30)
said = 'Here: {"width": 200}' if "plan" in sent else "no idea"
print(json.dumps({"type": "stream_event", "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": said}}}))
print(json.dumps({"type": "result", "is_error": False, "usage": {}}))
"""


@pytest.fixture
def ask(tmp_path, monkeypatch):
    script = tmp_path / "claude.py"
    script.write_text(FAKE)
    command = cli_chat.claude_command

    @asynccontextmanager
    async def cli_run(*_):
        yield "claude", None

    class Lookup:
        __enter__ = lambda self: self  # noqa: E731
        __exit__ = lambda self, *_: None  # noqa: E731
        get = lambda self, *_: SimpleNamespace(enabled=True)  # noqa: E731
        expunge = lambda self, _: None  # noqa: E731

    monkeypatch.setattr(cli_chat, "Session", lambda _: Lookup())
    monkeypatch.setattr(cli_chat, "cli_run", cli_run)
    monkeypatch.setattr(cli_chat, "find_cli", lambda _: "claude")
    monkeypatch.setattr(cli_chat, "claude_command", lambda _, *rest: command([sys.executable, str(script)], *rest))

    def run(text, picture=None, seconds=20):
        config = {"kind": "cli_claude", "model": "a-model", "connection_id": "x"}
        found = asyncio.run(one_shot.answer(config, None, None, Size, "You read plans.", text, picture, seconds=seconds))
        return found, *json.loads((tmp_path / "claude.py.seen").read_text(encoding="utf-8"))

    return run


def test_the_picture_goes_in_the_message_and_no_tool_is_open(ask):
    found, line, sent = ask("Read this plan.", b"\xff\xd8\xffplan")
    assert found.width == 200
    assert line[line.index("--tools") + 1] == "" and "--mcp-config" not in line
    assert line[line.index("--input-format") + 1] == "stream-json"
    image, text = json.loads(sent)["message"]["content"]
    assert base64.b64decode(image["source"]["data"]) == b"\xff\xd8\xffplan" and text["text"] == "Read this plan."


def test_a_text_alone_is_sent_as_it_is(ask):
    found, line, sent = ask("the plan is 200 ft wide")
    assert found.width == 200 and sent == "the plan is 200 ft wide" and "--input-format" not in line


def test_an_answer_in_another_form_is_refused(ask):
    with pytest.raises(ServiceError) as refused:
        ask("anything")
    assert refused.value.status_code == 502


def test_a_busy_connection_does_not_keep_the_person_waiting(ask):
    with pytest.raises(ServiceError) as late:
        ask("wait", seconds=1)
    assert late.value.status_code == 504
