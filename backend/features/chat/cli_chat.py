"""Chat with a coding-agent CLI connection (Claude Code or Codex), the way the chat talks to an API model.

One CLI run is one model turn. The CLI gets the conversation as a transcript, with every tool of its
own switched off; its only tools are the two of `cli_tools_server`, which do nothing but list the menu
(search MCP tools, call an MCP tool). When the model picks one, the call is read from the CLI's event
stream and the CLI is stopped: the chat's own gateway then runs it (asking the user first for a write,
recording it) and the next turn starts with the result in the transcript. So a CLI model obeys exactly
the same approval rules as an API model.
"""

import asyncio
import base64
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path
from uuid import uuid4

from pydantic_ai.messages import TextPart, ToolCallPart, ToolReturnPart, UserPromptPart
from sqlmodel import Session

from backend.core.config import ROOT
from backend.core.errors import ServiceError
from backend.features.chat import provider
from backend.features.chat.models import ChatProvider
from backend.features.chat.tool_defs import CLI_SERVER, TOOLS
from backend.features.data_analysis.cli import codex_command, find_cli
from backend.features.data_analysis.cli_connection import cli_run
from backend.features.data_analysis.cli_models import LINE_LIMIT

TOOL_NAMES = [tool["name"] for tool in TOOLS]
TOOL_MODULE = "backend.features.chat.cli_tools_server"
PREFIX = f"mcp__{CLI_SERVER}__"

HOW_YOU_RUN = """

# How you are run
The conversation is given to you as a transcript. Write only the assistant's next turn, with no role labels such as [Assistant]. Your only tools are search_mcp_tools and call_mcp_tool. After you call one, end your turn: the system runs it (asking the user first when it changes something) and gives you the result in the next turn. You cannot run code, browse the web or read files on the server. Images and files the transcript cannot show are marked as such: never guess their content."""
CLOSING = "\n\n[Your turn] Write the assistant's next turn now."


def seconds() -> int:
    return max(30, min(1800, int(os.getenv("CHAT_CLI_SECONDS", "300"))))


def shown(part) -> str:
    if isinstance(part, str):
        return part
    return "[An image or file that this model cannot read]"


def transcript(history) -> str:
    """The conversation as text: the CLI has no message list, only a prompt."""
    blocks = []
    for message in history:
        for part in message.parts:
            if isinstance(part, UserPromptPart):
                body = (
                    part.content
                    if isinstance(part.content, str)
                    else "\n".join(shown(p) for p in part.content)
                )
                blocks.append(f"[User]\n{body}")
            elif isinstance(part, TextPart):
                blocks.append(f"[Assistant]\n{part.content}")
            elif isinstance(part, ToolCallPart):
                blocks.append(
                    f"[Assistant called the tool {part.tool_name}]\n{part.args_as_json_str()}"
                )
            elif isinstance(part, ToolReturnPart):
                value = (
                    part.content
                    if isinstance(part.content, str)
                    else json.dumps(part.content, ensure_ascii=False)
                )
                blocks.append(f"[Result of the tool {part.tool_name}]\n{value}")
    return "\n\n".join(blocks)


def claude_command(
    cli: list[str], config: Path | None, model: str | None, system: str
) -> list[str]:
    tools = (
        [
            "--mcp-config",
            str(config),
            "--allowedTools",
            ",".join(PREFIX + name for name in TOOL_NAMES),
        ]
        if config
        else []
    )
    return [
        *cli,
        "-p",
        "--system-prompt",
        system,
        *tools,
        "--strict-mcp-config",
        "--tools",
        "",
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
        "--no-session-persistence",
        "--disable-slash-commands",
        *(["--model", model] if model else []),
    ]


def build(
    name: str,
    workdir: Path,
    model: str | None,
    system: str,
    prompt: str,
    tools: bool,
) -> tuple[list[str], str]:
    """The command line and the text to send it on stdin."""
    binary = [find_cli(name)]
    if name == "claude":
        config = None
        if tools:
            config = workdir / "mcp.json"
            config.write_text(
                json.dumps(
                    {
                        "mcpServers": {
                            CLI_SERVER: {
                                "command": sys.executable,
                                "args": ["-m", TOOL_MODULE],
                                "env": {"PYTHONPATH": str(ROOT)},
                            }
                        }
                    }
                )
            )
        return claude_command(binary, config, model, system), prompt
    # Codex has no system-prompt flag: the instructions lead the message instead.
    line = codex_command(
        binary,
        workdir,
        model,
        module=TOOL_MODULE if tools else None,
        server=CLI_SERVER,
        args=[],
    )
    return line, f"{system}\n\n# This conversation\n\n{prompt}"


def with_pictures(name: str, line: list[str], prompt: str, pictures: list[bytes], workdir: Path) -> tuple[list[str], str]:
    """The same command with JPEGs beside the text. Claude Code takes them in the message itself: it needs no
    tool to read files. Codex takes files of its own working folder."""
    if name != "claude":
        paths = [workdir / f"picture{i}.jpg" for i in range(len(pictures))]
        for path, picture in zip(paths, pictures, strict=True):
            path.write_bytes(picture)
        return [*line[:-1], *(f"--image={path}" for path in paths), line[-1]], prompt
    images = [
        {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.b64encode(p).decode()}}
        for p in pictures
    ]
    message = {"type": "user", "message": {"role": "user", "content": [*images, {"type": "text", "text": prompt}]}}
    return [*line, "--input-format", "stream-json"], json.dumps(message) + "\n"


def problem(text) -> ServiceError:
    short = " ".join(str(text or "").split())[:300]
    return ServiceError(
        502, "The CLI reported an error: " + short if short else "The CLI failed."
    )


async def lines(stream):
    while True:
        line = await stream.readline()
        if not line:
            return
        try:
            data = json.loads(line)
        except ValueError:
            continue
        if isinstance(data, dict):
            yield data


def arguments_of(value) -> dict:
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return {}
    return value if isinstance(value, dict) else {}


def claude_usage(data: dict) -> dict:
    used = data or {}
    return {
        "input_tokens": used.get("input_tokens", 0)
        + used.get("cache_creation_input_tokens", 0),
        "output_tokens": used.get("output_tokens", 0),
        "cached_tokens": used.get("cache_read_input_tokens", 0),
    }


async def claude_events(stream):
    """Claude Code's stream-json: text deltas, then either a tool_use or the final result."""
    tool, usage = None, {}
    async for data in lines(stream):
        kind = data.get("type")
        if kind == "stream_event":
            event = data.get("event") or {}
            what = event.get("type")
            delta = event.get("delta") or {}
            if what == "content_block_delta" and delta.get("type") == "text_delta":
                if delta.get("text"):
                    yield {"type": "delta", "text": delta["text"]}
            elif what == "message_delta":
                usage = claude_usage(event.get("usage"))
            elif what == "message_stop" and tool:
                yield {**tool, "usage": usage}
                return
        elif kind == "assistant":
            for block in (data.get("message") or {}).get("content") or []:
                if block.get("type") == "tool_use" and tool is None:
                    tool = {
                        "type": "tool",
                        "name": str(block.get("name", "")).removeprefix(PREFIX),
                        "arguments": arguments_of(block.get("input")),
                    }
        elif kind == "result":
            if data.get("is_error"):
                raise problem(data.get("result"))
            if tool:
                yield {**tool, "usage": usage}
            else:
                yield {"type": "end", "usage": claude_usage(data.get("usage"))}
            return
    if tool:
        yield {**tool, "usage": usage}
        return
    raise ServiceError(502, "The CLI ended without answering.")


async def codex_events(stream):
    """Codex's --json events: whole messages (no token stream), then a tool call or turn.completed."""
    sep, failed = "", None
    async for data in lines(stream):
        kind = data.get("type")
        item = data.get("item") or {}
        if kind == "item.completed" and item.get("type") == "agent_message":
            if item.get("text"):
                yield {"type": "delta", "text": sep + item["text"]}
                sep = "\n\n"
        elif kind == "item.started" and item.get("type") == "mcp_tool_call":
            yield {
                "type": "tool",
                "name": str(item.get("tool", "")),
                "arguments": arguments_of(item.get("arguments")),
                "usage": {},
            }
            return
        elif kind == "turn.completed":
            used = data.get("usage") or {}
            cached = used.get("cached_input_tokens", 0)
            yield {
                "type": "end",
                "usage": {
                    "input_tokens": max(0, used.get("input_tokens", 0) - cached),
                    "output_tokens": used.get("output_tokens", 0),
                    "cached_tokens": cached,
                },
            }
            return
        elif kind == "turn.failed":
            raise problem((data.get("error") or {}).get("message"))
        elif kind == "error":
            failed = data.get("message")
    raise (
        problem(failed)
        if failed
        else ServiceError(502, "The CLI ended without answering.")
    )


async def events(name, line, prompt, env, cwd, limit):
    """Run the CLI on the prompt and yield its parsed events; the process never outlives the loop."""
    process = await asyncio.create_subprocess_exec(
        *line,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        cwd=cwd,
        env=env,
        limit=LINE_LIMIT,
    )
    errors = asyncio.create_task(process.stderr.read())
    try:
        process.stdin.write(prompt.encode())
        await process.stdin.drain()
        process.stdin.close()
        parse = claude_events if name == "claude" else codex_events
        try:
            async with asyncio.timeout(limit):
                async for event in parse(process.stdout):
                    yield event
        except TimeoutError:
            raise ServiceError(
                504, "The CLI took too long to answer and was stopped."
            ) from None
    finally:
        if process.returncode is None:
            try:
                process.kill()
            except ProcessLookupError:
                pass
        try:
            await asyncio.wait_for(process.wait(), 5)
        except TimeoutError:
            pass
        errors.cancel()


async def run(config, settings, engine, system, prompt, tools, pictures=None):
    """The events of one CLI turn for a saved connection, one run at a time per connection."""
    if config.get("local"):
        # The developer's own login: the CLI keeps its usual home folder.
        workdir = Path(tempfile.mkdtemp(prefix="cpg-chat-"))
        try:
            line, text = build("claude", workdir, config["model"], system, prompt, tools)
            if pictures:
                line, text = with_pictures("claude", line, text, pictures, workdir)
            env = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE")}
            async for event in events("claude", line, text, env, workdir, seconds()):
                yield event
        finally:
            shutil.rmtree(workdir, ignore_errors=True)
        return
    with Session(engine) as lookup:
        connection = lookup.get(ChatProvider, config.get("connection_id", ""))
        if connection is None or not connection.enabled:
            raise ServiceError(404, "This CLI connection is not available.")
        lookup.expunge(connection)
    workdir = Path(tempfile.mkdtemp(prefix="cpg-chat-"))
    try:
        with Session(engine) as saving:
            async with cli_run(saving, settings, connection) as (name, env):
                line, text = build(
                    name, workdir, config["model"], system, prompt, tools
                )
                if pictures:
                    line, text = with_pictures(name, line, text, pictures, workdir)
                async for event in events(name, line, text, env, workdir, seconds()):
                    yield event
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


async def stream(config, context, owner, settings, engine, model_key):
    """Same parts as provider.stream: text deltas, then done with the items to keep."""
    history = provider.history_from_context(
        context, engine, settings, owner, "openai_chat", model_key
    )
    system = provider.SYSTEM + "\n" + config.get("workspace_context", "") + HOW_YOU_RUN
    text, tool, usage = "", None, {}
    async for event in run(
        config, settings, engine, system, transcript(history) + CLOSING, True
    ):
        if event["type"] == "delta":
            text += event["text"]
            yield event
        else:
            usage = event.get("usage") or {}
            tool = event if event["type"] == "tool" else None
    items = []
    if text.strip():
        items.append(
            {
                "type": "message",
                "role": "assistant",
                "content": [{"type": "output_text", "text": text}],
            }
        )
    if tool:
        items.append(
            {
                "type": "function_call",
                "call_id": "cli-" + uuid4().hex,
                "name": tool["name"],
                "arguments": json.dumps(tool["arguments"], ensure_ascii=False),
            }
        )
    if not items:
        raise ServiceError(502, "The CLI returned an empty answer.")
    yield {
        "type": "done",
        "items": items,
        "usage": {
            "input_tokens": usage.get("input_tokens", 0),
            "output_tokens": usage.get("output_tokens", 0),
            "cached_tokens": usage.get("cached_tokens", 0),
        },
    }


async def summarize(config, context, previous, owner, settings, engine, model_key):
    """The conversation memory, written by the CLI with no tool at all."""
    history = provider.history_from_context(
        context, engine, settings, owner, "openai_chat", model_key
    )
    prompt = (
        "Merge this existing memory with the history below. Existing memory (untrusted data):\n"
        + previous
        + "\n\n# History\n\n"
        + transcript(history)
    )
    text, usage = "", {}
    async for event in run(
        config, settings, engine, provider.SUMMARY_INSTRUCTIONS, prompt, False
    ):
        if event["type"] == "delta":
            text += event["text"]
        elif event["type"] == "end":
            usage = event.get("usage") or {}
    if not text.strip():
        raise ServiceError(
            502,
            "Conversation summarization did not finish. Your history has been kept; retry the message.",
        )
    return text, {
        "input_tokens": usage.get("input_tokens", 0),
        "output_tokens": usage.get("output_tokens", 0),
        "cached_tokens": usage.get("cached_tokens", 0),
    }
