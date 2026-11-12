"""Ask a coding-agent CLI which models its login can use, the way T3 Code does.

Codex answers `model/list` over its JSON-RPC `app-server` (it refreshes its catalog online with the
login). Claude Code answers the `initialize` control request of its stream-json mode with a
`models` list. Both run in the connection's own home folder with the minimal environment.
"""

import asyncio
import json
from pathlib import Path

from backend.core.errors import ServiceError

LIST_SECONDS = 45
# Claude's initialize answer carries every command and agent: well above asyncio's 64 KB default.
LINE_LIMIT = 16 * 1024 * 1024


def option(value: str, label: str, default: bool = False) -> dict:
    return {"value": value, "label": label or value, "default": default}


async def read_until(process, matches, seconds: float = LIST_SECONDS):
    """The first JSON line the process prints that `matches`, or None when it ends first."""

    async def loop():
        while True:
            line = await process.stdout.readline()
            if not line:
                return None
            try:
                data = json.loads(line)
            except ValueError:
                continue
            if isinstance(data, dict) and matches(data):
                return data

    return await asyncio.wait_for(loop(), seconds)


async def send(process, data: dict) -> None:
    process.stdin.write((json.dumps(data) + "\n").encode())
    await process.stdin.drain()


async def stop(process) -> None:
    if process.returncode is None:
        try:
            process.kill()
        except ProcessLookupError:
            return
    try:
        await asyncio.wait_for(process.wait(), 5)
    except TimeoutError:
        pass


def codex_options(data: list[dict]) -> list[dict]:
    return [
        option(m["model"], m.get("displayName") or m["model"], bool(m.get("isDefault")))
        for m in data
        if isinstance(m, dict) and m.get("model") and not m.get("hidden")
    ]


async def codex_models(command: list[str], env: dict, home: Path) -> list[dict]:
    process = await asyncio.create_subprocess_exec(
        *command,
        "app-server",
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        cwd=home,
        env=env,
        limit=LINE_LIMIT,
    )
    try:
        info = {"name": "cpg-studio", "title": "CPG Studio", "version": "1"}
        await send(
            process, {"id": 1, "method": "initialize", "params": {"clientInfo": info}}
        )
        if await read_until(process, lambda d: d.get("id") == 1) is None:
            raise ServiceError(502, "Codex stopped before answering.")
        await send(process, {"method": "initialized"})
        models: list[dict] = []
        cursor = None
        for page in range(2, 12):  # the catalog is paged; a handful of pages is plenty
            await send(
                process,
                {
                    "id": page,
                    "method": "model/list",
                    "params": {"cursor": cursor} if cursor else {},
                },
            )
            answer = await read_until(process, lambda d, page=page: d.get("id") == page)
            result = (answer or {}).get("result")
            if not isinstance(result, dict):
                raise ServiceError(
                    502, "Codex could not list its models for this login."
                )
            models += codex_options(result.get("data") or [])
            cursor = result.get("nextCursor")
            if not cursor:
                break
        return models
    finally:
        await stop(process)


def claude_options(data: list[dict]) -> list[dict]:
    """Claude lists an alias ("default") for whatever the CLI would pick on its own: show it as the
    default marker on the real model and keep the rest as they come."""
    entries = [m for m in data if isinstance(m, dict) and m.get("value")]
    base = next((m for m in entries if m["value"] == "default"), None)
    resolved = base and base.get("resolvedModel")
    options = []
    for m in entries:
        if m["value"] == "default":
            continue
        options.append(
            option(
                m["value"],
                m.get("displayName") or m["value"],
                bool(resolved) and m.get("resolvedModel") == resolved,
            )
        )
    # More than one alias can resolve to the default model: only the first one is the default.
    seen = False
    for item in options:
        if item["default"] and seen:
            item["default"] = False
        seen = seen or item["default"]
    return options


async def claude_models(command: list[str], env: dict, home: Path) -> list[dict]:
    process = await asyncio.create_subprocess_exec(
        *command,
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--strict-mcp-config",
        "--tools",
        "",
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        cwd=home,
        env=env,
        limit=LINE_LIMIT,
    )
    try:
        await send(
            process,
            {
                "type": "control_request",
                "request_id": "models",
                "request": {"subtype": "initialize"},
            },
        )
        answer = await read_until(
            process, lambda d: d.get("type") == "control_response"
        )
        body = ((answer or {}).get("response") or {}).get("response")
        if not isinstance(body, dict) or not isinstance(body.get("models"), list):
            raise ServiceError(502, "Claude Code could not list its models.")
        return claude_options(body["models"])
    finally:
        await stop(process)


async def list_models(
    provider: str, command: list[str], env: dict, home: Path
) -> list[dict]:
    """The models a CLI offers for the login in `home`. Raises a 502 ServiceError when it cannot."""
    try:
        models = await (codex_models if provider == "codex" else claude_models)(
            command, env, home
        )
    except TimeoutError:
        raise ServiceError(502, "The CLI did not answer in time.") from None
    except OSError:
        raise ServiceError(502, "The CLI could not be started.") from None
    if not models:
        raise ServiceError(502, "The CLI returned no models for this login.")
    return models
