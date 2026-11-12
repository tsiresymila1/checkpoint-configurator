"""CLI connections saved in Connections: the imported login file, who can use it, and the run."""

import asyncio
import json
import sys

import pytest
from sqlmodel import Session
from test_auth import setup
from test_auth import workspace as workspace  # noqa: PLC0414
from test_client_data import scanned

from backend.core.errors import ServiceError
from backend.features.chat.models import ChatProvider
from backend.features.data_analysis import cli_auth, cli_connection
from backend.features.data_analysis import router as analysis_router
from backend.features.data_analysis.planner import Outcome

CLAUDE_LOGIN = {
    "claudeAiOauth": {"accessToken": "a-secret", "refreshToken": "r-secret"}
}
CODEX_LOGIN = {
    "auth_mode": "chatgpt",
    "tokens": {"access_token": "a-secret", "refresh_token": "r-secret"},
}


def connection(kind="cli_codex", login=CODEX_LOGIN, **changes):
    body = {
        "name": "Team Codex",
        "kind": kind,
        "models": ["gpt-6-luna"],
        "default_model": "gpt-6-luna",
        "shared": True,
        "auth_file": json.dumps(login),
        **changes,
    }
    return body


def test_a_login_file_is_checked_for_the_cli_it_is_imported_to():
    ok = cli_auth.check_auth_file("codex", json.dumps(CODEX_LOGIN))
    assert json.loads(ok) == CODEX_LOGIN and " " not in ok
    key = cli_auth.check_auth_file("codex", json.dumps({"OPENAI_API_KEY": "sk-x"}))
    assert "sk-x" in key
    cli_auth.check_auth_file("claude", json.dumps(CLAUDE_LOGIN))
    for provider, text in (
        ("claude", json.dumps(CODEX_LOGIN)),
        ("codex", json.dumps(CLAUDE_LOGIN)),
        ("codex", "not json"),
        ("codex", "[]"),
        ("codex", json.dumps({"tokens": {"access_token": "only"}})),
        ("claude", " " * (cli_auth.MAX_AUTH_BYTES + 1)),
    ):
        with pytest.raises(ServiceError) as wrong:
            cli_auth.check_auth_file(provider, text)
        assert wrong.value.status_code == 422
        assert "secret" not in str(wrong.value.detail)


def test_the_cli_only_inherits_what_it_needs_from_the_server(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-server")
    monkeypatch.setenv("DATABASE_URL", "sqlite:///x")
    monkeypatch.setenv("HTTPS_PROXY", "http://proxy:3128")
    env = cli_auth.cli_env("codex", tmp_path)
    assert env["CODEX_HOME"] == str(tmp_path) and env["HOME"] == str(tmp_path)
    assert env["HTTPS_PROXY"] == "http://proxy:3128" and "PATH" in env
    assert "OPENAI_API_KEY" not in env and "DATABASE_URL" not in env
    assert cli_auth.cli_env("claude", tmp_path)["CLAUDE_CONFIG_DIR"] == str(tmp_path)


def test_a_cli_connection_keeps_the_login_encrypted_and_only_for_the_analysis(
    workspace,
):
    app, client = workspace
    setup(client)
    made = client.post("/api/chat/providers", json=connection())
    assert made.status_code == 201, made.text
    value = made.json()
    assert value["has_key"] and value["kind"] == "cli_codex"
    assert "a-secret" not in made.text and "auth_file" not in value
    with Session(app.state.engine) as session:
        stored = session.get(ChatProvider, value["id"])
        assert stored.secret and "a-secret" not in stored.secret
    home = cli_auth.home_of(app.state.settings.data_dir, value["id"])
    assert json.loads((home / "auth.json").read_text()) == CODEX_LOGIN
    # The chat offers it too, like any other model connection.
    chat = client.get("/api/chat/config").json()
    assert value["id"] + "::gpt-6-luna" in {m["value"] for m in chat["model_options"]}
    # A wrong file, an API key on a CLI, or a login file on an API are refused.
    wrong = connection(login=CLAUDE_LOGIN)
    assert client.post("/api/chat/providers", json=wrong).status_code == 422
    assert (
        client.post("/api/chat/providers", json=connection(api_key="sk-x")).status_code
        == 422
    )
    api = {
        "name": "Gateway",
        "kind": "openai_chat",
        "base_url": "http://127.0.0.1:7777/v1",
        "models": ["m"],
        "default_model": "m",
        "auth_file": json.dumps(CODEX_LOGIN),
    }
    assert client.post("/api/chat/providers", json=api).status_code == 422
    # Switching to the other CLI needs its own login file.
    url = f"/api/chat/providers/{value['id']}"
    other = connection("cli_claude", CLAUDE_LOGIN, auth_file="")
    assert client.put(url, json=other).status_code == 422
    done = client.put(
        url,
        json=connection(
            "cli_claude", CLAUDE_LOGIN, models=["sonnet"], default_model="sonnet"
        ),
    )
    assert done.status_code == 200, done.text
    assert json.loads((home / ".credentials.json").read_text()) == CLAUDE_LOGIN
    # Keeping the login while renaming does not require importing it again.
    kept = connection(
        "cli_claude",
        CLAUDE_LOGIN,
        auth_file="",
        name="Renamed",
        models=["sonnet"],
        default_model="sonnet",
    )
    assert client.put(url, json=kept).json()["has_key"] is True
    cleared = client.put(url, json={**kept, "clear_key": True})
    assert cleared.json()["has_key"] is False and not home.exists()


def test_the_analysis_offers_and_runs_a_cli_connection(workspace, monkeypatch):
    app, client = workspace
    setup(client)
    _, base = scanned(client, app)
    project_id = base.split("/")[3]
    made = client.post("/api/chat/providers", json=connection()).json()
    status = f"/api/projects/{project_id}/analysis/status"
    monkeypatch.setenv("ANALYSIS_AI_ENABLED", "true")
    monkeypatch.delenv("ANALYSIS_DEV_CLI", raising=False)
    value = made["id"] + "::gpt-6-luna"
    assert client.get(status).json() == {
        "enabled": True,
        "models": [
            {
                "value": value,
                "label": "Team Codex · gpt-6-luna",
                "connection_id": made["id"],
                "connection_name": "Team Codex",
                "model_name": "gpt-6-luna",
                "kind": "cli_codex",
                "default": True,
            }
        ],
    }
    seen = {}

    async def fake(session, settings, row, model, files, prompt, deal=None, **_):
        seen.update(kind=row.kind, model=model, files=[n for n, _ in files])
        return Outcome({"title": "T"}, {"queries": 0}, [])

    monkeypatch.setattr(analysis_router, "analyze_with_connection", fake)
    url = f"/api/projects/{project_id}/analysis/run"
    done = client.post(
        url, json={"prompt": "How many rows?", "file_ids": ["f1"], "model": value}
    )
    assert done.status_code == 200, done.text
    assert done.json()["model"] == "Team Codex · gpt-6-luna"
    assert seen == {
        "kind": "cli_codex",
        "model": "gpt-6-luna",
        "files": ["pallets.csv"],
    }
    # A connection without a login file cannot run.
    client.put(
        f"/api/chat/providers/{made['id']}",
        json={**connection(auth_file=""), "clear_key": True},
    )
    empty = client.post(
        url, json={"prompt": "How many rows?", "file_ids": ["f1"], "model": value}
    )
    assert empty.status_code == 503


def test_a_run_uses_its_own_home_and_saves_the_login_the_cli_renewed(
    workspace, tmp_path, monkeypatch
):
    app, client = workspace
    setup(client)
    made = client.post("/api/chat/providers", json=connection()).json()
    settings = app.state.settings
    home = cli_auth.home_of(settings.data_dir, made["id"])
    renewed = {
        "auth_mode": "chatgpt",
        "tokens": {"access_token": "new-access", "refresh_token": "new-refresh"},
    }
    script = tmp_path / "fake_codex.py"
    script.write_text(
        "import json, os, sys\n"
        "home = os.environ['CODEX_HOME']\n"
        "seen = {'home': home, 'key': os.environ.get('OPENAI_API_KEY'),\n"
        "        'login': json.load(open(home + '/auth.json')), 'args': sys.argv[1:]}\n"
        f"open({str(tmp_path / 'seen.json')!r}, 'w').write(json.dumps(seen))\n"
        f"open(home + '/auth.json', 'w').write({json.dumps(json.dumps(renewed))})\n"
    )
    monkeypatch.setenv("OPENAI_API_KEY", "sk-server")
    with Session(app.state.engine) as session:
        row = session.get(ChatProvider, made["id"])
        with pytest.raises(ServiceError) as ended:
            asyncio.run(
                cli_connection.analyze_with_connection(
                    session,
                    settings,
                    row,
                    "gpt-6-luna",
                    [("data.csv", b"sku,qty\nA,1\n")],
                    "Total",
                    cli=[sys.executable, str(script)],
                )
            )
        assert ended.value.status_code == 502  # the fake hands in no report
        seen = json.loads((tmp_path / "seen.json").read_text())
        assert seen["home"] == str(home) and seen["key"] is None
        assert seen["login"] == CODEX_LOGIN
        assert "gpt-6-luna" in seen["args"]
        session.refresh(row)
        stored = cli_connection.cipher(settings).decrypt(row.secret.encode()).decode()
        assert json.loads(stored) == renewed


CODEX_SERVER = """
import json, os, sys
for line in sys.stdin:
    message = json.loads(line)
    if message.get("method") == "initialize":
        print(json.dumps({"method": "remoteControl/status/changed", "params": {}}), flush=True)
        print(json.dumps({"id": message["id"], "result": {}}), flush=True)
    elif message.get("method") == "model/list":
        cursor = message["params"].get("cursor")
        data = [{"model": "gpt-a", "displayName": "GPT A", "isDefault": True}]
        more = "next"
        if cursor:
            data = [{"model": "gpt-b", "displayName": "GPT B"}, {"model": "hid", "hidden": True}]
            more = None
        print(json.dumps({"id": message["id"], "result": {"data": data, "nextCursor": more}}), flush=True)
"""

CLAUDE_SERVER = """
import json, sys
for line in sys.stdin:
    message = json.loads(line)
    if message.get("type") == "control_request":
        models = [
            {"value": "default", "resolvedModel": "claude-s", "displayName": "Default"},
            {"value": "opus", "resolvedModel": "claude-o", "displayName": "Opus"},
            {"value": "sonnet", "resolvedModel": "claude-s", "displayName": "Sonnet"},
            {"value": "claude-s", "resolvedModel": "claude-s", "displayName": "Sonnet full"},
        ]
        print(json.dumps({"type": "system"}), flush=True)
        answer = {"subtype": "success", "request_id": "models", "response": {"models": models}}
        print(json.dumps({"type": "control_response", "response": answer}), flush=True)
"""


def serve(tmp_path, source, name):
    script = tmp_path / name
    script.write_text(source)
    return [sys.executable, str(script)]


def test_the_models_of_a_cli_come_from_the_cli_itself(tmp_path, monkeypatch):
    from backend.features.data_analysis import cli_models

    # Codex answers `model/list` page by page; hidden models are left out.
    codex = serve(tmp_path, CODEX_SERVER, "codex_server.py")
    models = asyncio.run(cli_models.codex_models(codex, {}, tmp_path))
    assert [(m["value"], m["label"], m["default"]) for m in models] == [
        ("gpt-a", "GPT A", True),
        ("gpt-b", "GPT B", False),
    ]
    # Claude lists its models in the answer to the initialize request; the "default" alias marks
    # the real model it stands for (only the first alias of it).
    claude = serve(tmp_path, CLAUDE_SERVER, "claude_server.py")
    models = asyncio.run(cli_models.claude_models(claude, {}, tmp_path))
    assert [(m["value"], m["default"]) for m in models] == [
        ("opus", False),
        ("sonnet", True),
        ("claude-s", False),
    ]
    # A CLI that never answers is a 502, not a hang.
    hang = serve(tmp_path, "import time\ntime.sleep(30)\n", "hang.py")
    monkeypatch.setattr(cli_models, "LIST_SECONDS", 0.5)
    with pytest.raises(ServiceError) as late:
        asyncio.run(cli_models.list_models("codex", hang, {}, tmp_path))
    assert late.value.status_code == 502


def test_listing_models_uses_a_temporary_home_and_keeps_the_renewed_login(
    workspace, tmp_path
):
    app, client = workspace
    setup(client)
    made = client.post("/api/chat/providers", json=connection()).json()
    settings = app.state.settings
    renewed = {
        "auth_mode": "chatgpt",
        "tokens": {"access_token": "new-access", "refresh_token": "new-refresh"},
    }
    renewing = (
        "import os\n"
        "open(os.environ['CODEX_HOME'] + '/auth.json', 'w').write("
        + repr(json.dumps(renewed))
        + ")\n"
        + CODEX_SERVER
    )
    command = serve(tmp_path, renewing, "codex_server.py")
    homes = settings.data_dir / "cli-homes"
    with Session(app.state.engine) as session:
        row = session.get(ChatProvider, made["id"])
        # No login given: the stored one is used, and what the CLI renewed is saved back.
        models, back = asyncio.run(
            cli_connection.list_cli_models(
                session, settings, "cli_codex", None, row, cli=command
            )
        )
        assert [m["value"] for m in models] == ["gpt-a", "gpt-b"] and back is None
        session.refresh(row)
        stored = cli_connection.cipher(settings).decrypt(row.secret.encode()).decode()
        assert json.loads(stored) == renewed
        # An import that is not saved yet has no stored copy: the renewed text goes back to the form.
        _, back = asyncio.run(
            cli_connection.list_cli_models(
                session,
                settings,
                "cli_codex",
                json.dumps(CODEX_LOGIN),
                None,
                cli=command,
            )
        )
        assert json.loads(back) == renewed
        # The stored login belongs to the other CLI: a login must be imported.
        with pytest.raises(ServiceError) as none:
            asyncio.run(
                cli_connection.list_cli_models(
                    session, settings, "cli_claude", None, row, cli=command
                )
            )
        assert none.value.status_code == 422
    # The temporary homes never stay behind.
    assert [p.name for p in homes.iterdir()] == [made["id"]]


def test_the_models_route_lists_an_endpoint_and_falls_back_for_a_cli(
    workspace, monkeypatch
):
    from backend.features.chat import router as chat_router

    _, client = workspace
    setup(client)
    asked = {}

    async def endpoint(kind, base_url, key):
        asked.update(kind=kind, base_url=base_url, key=key)
        return [{"value": "m-1", "label": "m-1", "default": False}]

    monkeypatch.setattr(chat_router, "api_models", endpoint)
    url = "http://127.0.0.1:7777/v1"
    api = {"kind": "openai_chat", "base_url": url + "/", "api_key": "k1"}
    done = client.post("/api/chat/providers/models", json=api)
    assert done.status_code == 200, done.text
    assert done.json()["models"][0]["value"] == "m-1" and done.json()["source"] == "api"
    assert asked == {"kind": "openai_chat", "base_url": url, "key": "k1"}
    # A saved key is reused for the same URL, never forwarded to another one.
    saved = client.post(
        "/api/chat/providers",
        json={
            "name": "G",
            "kind": "openai_chat",
            "base_url": url,
            "api_key": "saved-key",
            "models": ["m"],
            "default_model": "m",
        },
    ).json()
    same = {"kind": "openai_chat", "base_url": url, "connection_id": saved["id"]}
    assert client.post("/api/chat/providers/models", json=same).status_code == 200
    assert asked["key"] == "saved-key"
    other = {**same, "base_url": "http://127.0.0.1:9999/v1"}
    assert client.post("/api/chat/providers/models", json=other).status_code == 422

    # A CLI that cannot be asked gives common names, with the reason.
    async def broken(*args, **kwargs):
        raise ServiceError(502, "The CLI could not be started.")

    monkeypatch.setattr(chat_router, "list_cli_models", broken)
    body = {"kind": "cli_codex", "auth_file": json.dumps(CODEX_LOGIN)}
    fallback = client.post("/api/chat/providers/models", json=body).json()
    assert fallback["source"] == "suggested"
    assert "could not be started" in fallback["message"]
    assert fallback["models"][0]["default"] is True
    wrong = {"kind": "cli_claude", "auth_file": json.dumps(CODEX_LOGIN)}
    assert client.post("/api/chat/providers/models", json=wrong).status_code == 422


def test_an_endpoint_model_list_never_repeats_the_key(monkeypatch):
    import httpx

    from backend.features.chat import model_list

    def handler(request):
        if "refuse" in str(request.url):
            return httpx.Response(401, json={"error": "bad key sk-secret"})
        if "x-api-key" in request.headers:  # Anthropic
            assert request.headers["x-api-key"] == "sk-secret"
            data = [{"id": "claude-x", "display_name": "Claude X"}]
            return httpx.Response(200, json={"data": data})
        assert request.headers["authorization"] == "Bearer sk-secret"
        data = [{"id": "b"}, {"id": "a"}, {"nope": 1}]
        return httpx.Response(200, json={"data": data})

    real = httpx.AsyncClient
    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(
        model_list.httpx, "AsyncClient", lambda **kw: real(transport=transport, **kw)
    )
    listed = asyncio.run(
        model_list.api_models("openai_chat", "http://x/v1", "sk-secret")
    )
    assert [m["value"] for m in listed] == ["a", "b"]
    claude = asyncio.run(model_list.api_models("anthropic", "http://x", "sk-secret"))
    assert claude[0] == {"value": "claude-x", "label": "Claude X", "default": False}
    with pytest.raises(ServiceError) as refused:
        asyncio.run(
            model_list.api_models("openai_chat", "http://x/refuse", "sk-secret")
        )
    assert "sk-secret" not in refused.value.detail


def test_a_login_without_tokens_is_refused_and_never_replaces_a_good_one(
    workspace, tmp_path
):
    app, client = workspace
    setup(client)
    blank = {"claudeAiOauth": {"accessToken": "", "refreshToken": "", "expiresAt": 0}}
    # Importing a file the CLI blanked after a failed renewal says what happened.
    refused = client.post("/api/chat/providers", json=connection("cli_claude", blank))
    assert refused.status_code == 422 and "no tokens" in refused.json()["detail"]
    made = client.post(
        "/api/chat/providers", json=connection("cli_claude", CLAUDE_LOGIN)
    ).json()
    settings = app.state.settings
    home = cli_auth.home_of(settings.data_dir, made["id"])
    # The CLI fails to renew and blanks its file: the saved login stays, and the next run starts
    # again from it.
    script = tmp_path / "fake_claude.py"
    script.write_text(
        "import os\n"
        "path = os.environ['CLAUDE_CONFIG_DIR'] + '/.credentials.json'\n"
        f"open(path, 'w').write({json.dumps(json.dumps(blank))})\n"
    )
    with Session(app.state.engine) as session:
        row = session.get(ChatProvider, made["id"])
        with pytest.raises(ServiceError):
            asyncio.run(
                cli_connection.analyze_with_connection(
                    session,
                    settings,
                    row,
                    "sonnet",
                    [("data.csv", b"sku,qty\nA,1\n")],
                    "Total",
                    cli=[sys.executable, str(script)],
                )
            )
        session.refresh(row)
        stored = cli_connection.cipher(settings).decrypt(row.secret.encode()).decode()
        assert json.loads(stored) == CLAUDE_LOGIN

        async def start():
            async with cli_connection.cli_run(session, settings, row):
                return cli_auth.read_auth(home, "claude")

        assert json.loads(asyncio.run(start())) == CLAUDE_LOGIN
        # A login already empty in the database (saved before this check) is reported as expired.
        row.secret = (
            cli_connection.cipher(settings).encrypt(json.dumps(blank).encode()).decode()
        )
        session.add(row)
        session.commit()
        with pytest.raises(ServiceError) as expired:
            asyncio.run(cli_connection.cli_limits(session, settings, row))
        assert expired.value.status_code == 503
        assert "expired" in expired.value.detail
