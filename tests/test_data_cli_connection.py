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
    # The chat never offers it; the analysis does.
    chat = client.get("/api/chat/config")
    assert all("::" not in m for m in chat.json().get("models", []))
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
        "models": [{"value": value, "label": "Team Codex · gpt-6-luna"}],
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
