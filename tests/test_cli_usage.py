"""The 5-hour, weekly and monthly limits of a CLI connection's login."""

import asyncio
import json
import sys

from sqlmodel import Session
from test_chat import chat as chat  # noqa: PLC0414
from test_chat import login, member

from backend.features.chat import router as chat_router
from backend.features.chat.models import ChatProvider
from backend.features.data_analysis import cli_connection, cli_usage

CODEX_LOGIN = {
    "auth_mode": "chatgpt",
    "tokens": {"access_token": "a-secret", "refresh_token": "r-secret"},
}

# What `codex app-server` answered for a free plan, and for a paid one (two windows).
CODEX_FREE = {
    "rateLimits": {
        "limitId": "codex",
        "planType": "free",
        "primary": {
            "usedPercent": 94,
            "windowDurationMins": 43200,
            "resetsAt": 1797005468,
        },
        "secondary": None,
    }
}
CODEX_PAID = {
    "rateLimits": {"limitId": "codex", "planType": "plus"},
    "rateLimitsByLimitId": {
        "codex": {
            "limitId": "codex",
            "planType": "plus",
            "primary": {
                "usedPercent": 61,
                "windowDurationMins": 300,
                "resetsAt": 1777429830,
            },
            "secondary": {
                "usedPercent": 23,
                "windowDurationMins": 10080,
                "resetsAt": 1777959590,
            },
            "individualLimit": {"remainingPercent": 40, "resetsAt": 1777959590},
        },
        "other": {"primary": {"usedPercent": 99}},
    },
}
CLAUDE_PRO = {
    "subscription_type": "pro",
    "rate_limits_available": True,
    "rate_limits": {
        "five_hour": {
            "utilization": 33,
            "resets_at": "2026-11-12T09:19:59.861473+00:00",
        },
        "seven_day": {"utilization": 21, "resets_at": "2026-11-18T06:59:59+00:00"},
        "seven_day_opus": {"utilization": 8.5, "resets_at": None},
        "seven_day_sonnet": None,
        "extra_usage": {"is_enabled": True, "utilization": 12},
    },
}


def test_codex_limits_become_windows_by_their_real_length():
    free = cli_usage.codex_usage(CODEX_FREE)
    assert free["available"] and free["plan"] == "free"
    # A free plan has one window, and its 30 days make it the monthly one.
    assert [(w["kind"], w["label"], w["used_percent"]) for w in free["windows"]] == [
        ("monthly", "Month", 94.0)
    ]
    assert free["windows"][0]["resets_at"].startswith("2026-")
    paid = cli_usage.codex_usage(CODEX_PAID)
    assert [(w["id"], w["kind"], w["used_percent"]) for w in paid["windows"]] == [
        ("primary", "session", 61.0),
        ("secondary", "weekly", 23.0),
        ("individual", "monthly", 60.0),
    ]
    assert paid["windows"][0]["label"] == "5 hours"
    # Without a reported length, paid plans mean 5 hours then a week.
    bare = cli_usage.codex_usage(
        {
            "rateLimits": {
                "planType": "plus",
                "primary": {"usedPercent": 10},
                "secondary": {"usedPercent": 20},
            }
        }
    )
    assert [w["kind"] for w in bare["windows"]] == ["session", "weekly"]
    assert cli_usage.codex_usage({"rateLimits": {}})["available"] is False


def test_claude_limits_become_windows():
    pro = cli_usage.claude_usage(CLAUDE_PRO)
    assert pro["plan"] == "pro"
    assert [(w["label"], w["used_percent"]) for w in pro["windows"]] == [
        ("5 hours", 33.0),
        ("Week", 21.0),
        ("Week · Opus", 8.5),
        ("Month · extra usage", 12.0),
    ]
    assert pro["windows"][0]["resets_at"] == "2026-11-12T09:19:59.861473+00:00"
    # An API-key login has no plan: it is reported as unavailable, not as an error.
    api = cli_usage.claude_usage({"rate_limits_available": False})
    assert api == {
        "available": False,
        "reason": "unsupported",
        "plan": None,
        "windows": [],
    }


APP_SERVER = """
import json, os, sys
for line in sys.stdin:
    message = json.loads(line)
    if message.get("method") == "initialize":
        print(json.dumps({"id": message["id"], "result": {}}), flush=True)
    elif message.get("method") == "account/rateLimits/read":
        open(os.environ["CODEX_HOME"] + "/auth.json", "w").write(%(renewed)s)
        print(json.dumps({"id": message["id"], "result": %(answer)s}), flush=True)
"""


def serve(tmp_path, source, name="codex.py"):
    script = tmp_path / name
    script.write_text(source)
    return [sys.executable, str(script)]


def test_the_limits_are_read_from_the_cli_and_the_renewed_login_is_kept(
    chat, tmp_path, monkeypatch
):
    monkeypatch.setattr(cli_connection, "USAGE_WAIT", 0.2)
    app, client = chat
    made = client.post(
        "/api/chat/providers",
        json={
            "name": "Team Codex",
            "kind": "cli_codex",
            "models": ["gpt-6-luna"],
            "default_model": "gpt-6-luna",
            "shared": True,
            "auth_file": json.dumps(CODEX_LOGIN),
        },
    ).json()
    renewed = {
        "auth_mode": "chatgpt",
        "tokens": {"access_token": "n", "refresh_token": "m"},
    }
    command = serve(
        tmp_path,
        APP_SERVER
        % {"renewed": repr(json.dumps(renewed)), "answer": json.dumps(CODEX_PAID)},
    )
    settings = app.state.settings
    with Session(app.state.engine) as session:
        row = session.get(ChatProvider, made["id"])
        value = asyncio.run(cli_connection.cli_limits(session, settings, row, command))
        assert [w["kind"] for w in value["windows"]] == ["session", "weekly", "monthly"]
        session.refresh(row)
        stored = cli_connection.cipher(settings).decrypt(row.secret.encode()).decode()
        assert json.loads(stored) == renewed
        # A connection busy with a response does not queue the check behind it.
        lock = cli_connection._locks.setdefault(row.id, asyncio.Lock())

        async def busy():
            async with lock:
                return await cli_connection.cli_limits(session, settings, row, command)

        try:
            asyncio.run(busy())
        except Exception as problem:  # noqa: BLE001
            assert getattr(problem, "status_code", None) == 409
        else:
            raise AssertionError("a busy connection must raise a 409")
        cli_connection._locks.pop(row.id, None)


def test_the_usage_route_is_cached_and_follows_the_connection_access(chat, monkeypatch):
    _app, client = chat
    made = client.post(
        "/api/chat/providers",
        json={
            "name": "Team Codex",
            "kind": "cli_codex",
            "models": ["gpt-6-luna"],
            "default_model": "gpt-6-luna",
            "shared": False,
            "auth_file": json.dumps(CODEX_LOGIN),
        },
    ).json()
    calls = []

    async def limits(session, settings, connection, cli=None):
        calls.append(connection.id)
        return cli_usage.codex_usage(CODEX_PAID)

    monkeypatch.setattr(chat_router, "cli_limits", limits)
    chat_router.usage_cache.clear()
    url = f"/api/chat/providers/{made['id']}/usage"
    first = client.get(url).json()
    assert first["available"] and first["windows"][0]["label"] == "5 hours"
    assert first["checked_at"] and first["stale"] is False
    client.get(url)
    assert len(calls) == 1  # the second read comes from the minute cache
    client.get(url + "?refresh=true")
    assert len(calls) == 2
    # A member who is not allowed on the connection cannot see it, nor that it exists.
    member(client, tools=["chat"])
    login(client, "member")
    assert client.get(url).status_code == 404
    assert client.get("/api/chat/providers/nope/usage").status_code == 404
    # A failing or busy CLI is reported as unavailable, with the last numbers when there are some.
    login(client, "admin")
    from backend.core.errors import ServiceError

    async def busy(session, settings, connection, cli=None):
        raise ServiceError(409, "busy")

    monkeypatch.setattr(chat_router, "cli_limits", busy)
    assert client.get(url).json()["available"]  # still cached
    stale = client.get(url + "?refresh=true").json()
    assert stale["available"] and stale["stale"] is True
    chat_router.usage_cache.clear()
    assert client.get(url).json()["reason"] == "busy"

    async def broken(session, settings, connection, cli=None):
        raise ServiceError(502, "The CLI could not be started.")

    monkeypatch.setattr(chat_router, "cli_limits", broken)
    error = client.get(url).json()
    assert error["available"] is False and "could not be started" in error["message"]
