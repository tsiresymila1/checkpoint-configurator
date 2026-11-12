"""How much of its plan a CLI login has used: the 5-hour, weekly and monthly limits, as T3 Code shows them.

Codex answers `account/rateLimits/read` over its JSON-RPC `app-server`; Claude Code answers the
`get_usage` control request of its stream-json mode. Both only report what the provider says: a login
that is an API key (no subscription) has no such limits and is reported as unavailable.
"""

import asyncio
from datetime import UTC, datetime
from pathlib import Path

from backend.core.errors import ServiceError
from backend.features.data_analysis.cli_models import (
    LINE_LIMIT,
    read_until,
    send,
    stop,
)

SESSION_MINUTES = 5 * 60
WEEK_MINUTES = 7 * 24 * 60
MONTH_MINUTES = 30 * 24 * 60
LABELS = {"session": "5 hours", "weekly": "Week", "monthly": "Month"}


def percent(value) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return max(0.0, min(100.0, float(value)))


def kind_for(minutes: int) -> str:
    if minutes >= MONTH_MINUTES:
        return "monthly"
    if minutes >= WEEK_MINUTES:
        return "weekly"
    return "session"


def window(id_, kind, used, resets_at=None, minutes=None, label=None) -> dict:
    return {
        "id": id_,
        "kind": kind,
        "label": label or LABELS[kind],
        "used_percent": used,
        "resets_at": resets_at,
        "window_minutes": minutes,
    }


def from_epoch(value) -> str | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value <= 0:
        return None
    return datetime.fromtimestamp(value, UTC).isoformat()


def from_text(value) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.fromisoformat(value).astimezone(UTC).isoformat()
    except ValueError:
        return None


def unavailable(reason: str) -> dict:
    return {"available": False, "reason": reason, "plan": None, "windows": []}


def codex_usage(result: dict) -> dict:
    """primary/secondary are positions, not durations: use the reported window length, and fall
    back to 5 hours / week (paid plans) or a month (free plans) when it is missing."""
    by_id = result.get("rateLimitsByLimitId")
    snapshot = (by_id or {}).get("codex") or result.get("rateLimits") or {}
    plan = snapshot.get("planType")
    monthly_plan = plan in {"free", "go"}
    windows = []
    for position, entry, fallback in (
        (
            "primary",
            snapshot.get("primary"),
            MONTH_MINUTES if monthly_plan else SESSION_MINUTES,
        ),
        ("secondary", snapshot.get("secondary"), WEEK_MINUTES),
    ):
        used = percent((entry or {}).get("usedPercent"))
        if used is None:
            continue
        minutes = entry.get("windowDurationMins")
        minutes = minutes if isinstance(minutes, int) and minutes > 0 else fallback
        windows.append(
            window(
                position,
                kind_for(minutes),
                used,
                from_epoch(entry.get("resetsAt")),
                minutes,
            )
        )
    individual = snapshot.get("individualLimit") or {}
    remaining = percent(individual.get("remainingPercent"))
    if remaining is not None:
        windows.append(
            window(
                "individual",
                "monthly",
                100 - remaining,
                from_epoch(individual.get("resetsAt")),
                label="Month · credit limit",
            )
        )
    if not windows:
        return unavailable("none")
    return {
        "available": True,
        "reason": "",
        "plan": plan if isinstance(plan, str) else None,
        "windows": windows,
    }


def claude_usage(response: dict) -> dict:
    limits = response.get("rate_limits")
    if not response.get("rate_limits_available") or not isinstance(limits, dict):
        return unavailable("unsupported")
    windows = []
    for key, kind, minutes in (
        ("five_hour", "session", SESSION_MINUTES),
        ("seven_day", "weekly", WEEK_MINUTES),
    ):
        entry = limits.get(key) or {}
        used = percent(entry.get("utilization"))
        if used is not None:
            windows.append(
                window(key, kind, used, from_text(entry.get("resets_at")), minutes)
            )
    for key, name in (("seven_day_opus", "Opus"), ("seven_day_sonnet", "Sonnet")):
        entry = limits.get(key) or {}
        used = percent(entry.get("utilization"))
        if used is not None:
            windows.append(
                window(
                    key,
                    "weekly",
                    used,
                    from_text(entry.get("resets_at")),
                    WEEK_MINUTES,
                    f"Week · {name}",
                )
            )
    extra = limits.get("extra_usage") or {}
    spent = percent(extra.get("utilization")) if extra.get("is_enabled") else None
    if spent is not None:
        windows.append(
            window("extra_usage", "monthly", spent, label="Month · extra usage")
        )
    if not windows:
        return unavailable("none")
    plan = response.get("subscription_type")
    return {
        "available": True,
        "reason": "",
        "plan": plan if isinstance(plan, str) else None,
        "windows": windows,
    }


async def codex_limits(command: list[str], env: dict, home: Path) -> dict:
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
        await send(
            process, {"id": 2, "method": "account/rateLimits/read", "params": {}}
        )
        answer = await read_until(process, lambda d: d.get("id") == 2)
        result = (answer or {}).get("result")
        if not isinstance(result, dict):
            # An API-key login has no plan limits: Codex answers with an error.
            return unavailable("unsupported")
        return codex_usage(result)
    finally:
        await stop(process)


async def claude_limits(command: list[str], env: dict, home: Path) -> dict:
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
                "request_id": "usage",
                "request": {"subtype": "get_usage"},
            },
        )
        answer = await read_until(
            process, lambda d: d.get("type") == "control_response"
        )
        body = ((answer or {}).get("response") or {}).get("response")
        if not isinstance(body, dict):
            return unavailable("unsupported")
        return claude_usage(body)
    finally:
        await stop(process)


async def read_limits(provider: str, command: list[str], env: dict, home: Path) -> dict:
    try:
        return await (codex_limits if provider == "codex" else claude_limits)(
            command, env, home
        )
    except TimeoutError:
        raise ServiceError(502, "The CLI did not answer in time.") from None
    except OSError:
        raise ServiceError(502, "The CLI could not be started.") from None
