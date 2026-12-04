"""The local CLI adapter: the two-tool MCP server, the command line, and the run around a CLI.

A fake CLI (a small Python script) stands in for Claude Code, so nothing real is started.
"""

import asyncio
import json
import sys
import textwrap
from pathlib import Path

import pytest
from test_auth import setup
from test_auth import workspace as workspace  # noqa: PLC0414
from test_client_data import scanned

from backend.core.config import ROOT
from backend.core.errors import ServiceError
from backend.features.data_analysis import cli, cli_server
from backend.features.data_analysis import router as analysis_router
from backend.features.data_analysis.planner import Outcome

FILES = [("data.csv", b"sku,qty\nA,1\nB,2\n")]
REPORT = {
    "title": "Total",
    "language": "en",
    "summary": "The files hold 3 units.",
    "blocks": [{"type": "kpi", "label": "Units", "query": "q1", "column": "total"}],
}
SQL = "SELECT SUM(qty) AS total FROM f1_data_csv"


def workdir(tmp_path):
    folder = tmp_path / "work"
    folder.mkdir()
    cli.write_workdir(folder, FILES)
    return folder


def test_the_server_offers_two_tools_and_only_accepts_a_checked_report(tmp_path):
    folder = workdir(tmp_path)
    server = cli_server.build(folder)

    async def play():
        names = [t.name for t in await server.list_tools()]
        assert names == ["run_sql", "submit_report"]
        with pytest.raises(Exception, match="Only SELECT"):
            await server.call_tool(
                "run_sql", {"sql": "DROP TABLE f1_data_csv", "purpose": "x"}
            )
        with pytest.raises(Exception, match="No query was run"):
            await server.call_tool("submit_report", {"report": REPORT})
        await server.call_tool("run_sql", {"sql": SQL, "purpose": "Total"})
        invented = {**REPORT, "summary": "The files hold 4,000 units."}
        with pytest.raises(Exception, match="not in any query result"):
            await server.call_tool("submit_report", {"report": invented})
        assert not (folder / "result.json").exists()
        await server.call_tool("submit_report", {"report": REPORT})

    asyncio.run(play())
    done = json.loads((folder / "result.json").read_text())
    assert done["report"]["blocks"][0]["value"] == "3" and done["queries"] == 1


def test_the_cli_is_started_with_every_built_in_tool_off():
    line = cli.command(["claude"], Path("mcp.json"), None, 1.5)
    assert line[0] == "claude" and "-p" in line
    assert line[line.index("--tools") + 1] == ""
    allowed = line[line.index("--allowedTools") + 1]
    assert allowed == "mcp__cpg__run_sql,mcp__cpg__submit_report"
    assert "--strict-mcp-config" in line and "--no-session-persistence" in line
    assert line[line.index("--max-budget-usd") + 1] == "1.5"
    assert "--model" not in line
    assert line[line.index("--system-prompt") + 1].startswith(
        "You are the data analyst"
    )
    assert cli.command(["claude"], Path("m"), "sonnet", 1)[-2:] == ["--model", "sonnet"]
    assert cli.cli_model("cli:claude") is None
    assert cli.cli_model("cli:claude:sonnet") == "sonnet"
    assert cli.cli_model("cli:codex") is None
    assert cli.cli_model("cli:codex:gpt-5") == "gpt-5"
    assert cli.cli_provider("cli:codex:gpt-5") == "codex"
    assert cli.cli_provider("cli:claude") == "claude"


def test_codex_runs_read_only_with_only_our_server_and_reads_its_prompt_on_stdin():
    line = cli.codex_command(["codex"], Path("work"), None)
    assert line[:2] == ["codex", "exec"] and line[-1] == "-"
    for flag in ("--ephemeral", "--ignore-user-config", "--json"):
        assert flag in line
    assert line[line.index("-s") + 1] == "read-only"
    assert line[line.index("-C") + 1] == "work"
    joined = " ".join(line)
    assert 'approval_policy="never"' in joined
    assert "mcp_servers.cpg.command=" in joined and "cli_server" in joined
    assert "-m" not in cli.codex_command(["codex"], Path("w"), None)[:-1]
    assert cli.codex_command(["codex"], Path("w"), "gpt-5")[-3:-1] == ["-m", "gpt-5"]


def test_codex_usage_adds_its_turns_and_splits_the_cached_input():
    events = "\n".join(
        [
            "not json",
            json.dumps({"type": "item.completed"}),
            json.dumps(
                {
                    "type": "turn.completed",
                    "usage": {
                        "input_tokens": 1000,
                        "cached_input_tokens": 900,
                        "output_tokens": 50,
                    },
                }
            ),
        ]
    )
    assert cli.codex_usage(events, 4) == {
        "requests": 1,
        "input_tokens": 100,
        "output_tokens": 50,
        "cache_read_tokens": 900,
        "cache_write_tokens": 0,
        "cost_usd": None,
        "queries": 4,
    }


FAKE = """
import asyncio, json, sys, time
from pathlib import Path
sys.path.insert(0, {root!r})
from backend.features.data_analysis.cli_server import build
args = sys.argv[1:]
config = Path(args[args.index("--mcp-config") + 1])
Path({seen!r}).write_text(sys.stdin.read() + "\\n" + " ".join(args))
if {mode!r} == "silent":
    print("I could not do it")
    sys.exit(0)
if {mode!r} == "expired":
    print(json.dumps({{"type": "result", "is_error": True, "result": "Failed to authenticate: OAuth session expired and could not be refreshed"}}))
    sys.exit(1)
if {mode!r} == "slow":
    time.sleep(30)
server = build(config.parent)
async def go():
    await server.call_tool("run_sql", {{"sql": {sql!r}, "purpose": "Total"}})
    await server.call_tool("submit_report", {{"report": {report!r}}})
asyncio.run(go())
print(json.dumps({{"type": "result", "num_turns": 3, "total_cost_usd": 0.01, "usage": {{
    "input_tokens": 10, "output_tokens": 20, "cache_read_input_tokens": 100,
    "cache_creation_input_tokens": 50}}}}))
"""


def fake(tmp_path, mode="ok"):
    script = tmp_path / f"fake_{mode}.py"
    seen = tmp_path / f"seen_{mode}.txt"
    script.write_text(
        textwrap.dedent(FAKE).format(
            root=str(ROOT), seen=str(seen), mode=mode, sql=SQL, report=REPORT
        )
    )
    return [sys.executable, str(script)], seen


def test_a_run_sends_the_schema_and_returns_the_validated_report(tmp_path, monkeypatch):
    made = []
    real = cli.tempfile.mkdtemp
    monkeypatch.setattr(
        cli.tempfile, "mkdtemp", lambda **k: made.append(real(**k)) or made[-1]
    )
    command, seen = fake(tmp_path)
    outcome = asyncio.run(
        cli.analyze_with_cli(FILES, "Total units", {"name": "Deal"}, cli=command)
    )
    assert isinstance(outcome, Outcome)
    assert outcome.report["blocks"][0]["value"] == "3" and outcome.steps == ["Total"]
    assert outcome.usage == {
        "requests": 3,
        "input_tokens": 10,
        "output_tokens": 20,
        "cache_read_tokens": 100,
        "cache_write_tokens": 50,
        "cost_usd": 0.01,
        "queries": 1,
    }
    prompt = seen.read_text()
    assert "f1_data_csv" in prompt and "Total units" in prompt
    assert "A,1" not in prompt  # tables are described, never dumped
    assert "--tools" in prompt and "--strict-mcp-config" in prompt
    assert made and not Path(made[0]).exists()  # the temporary files are gone


def test_a_cli_that_hands_in_nothing_or_hangs_ends_cleanly(tmp_path):
    silent, _ = fake(tmp_path, "silent")
    with pytest.raises(ServiceError) as none:
        asyncio.run(cli.analyze_with_cli(FILES, "x", cli=silent))
    assert none.value.status_code == 502 and "I could not do it" in none.value.detail
    expired, _ = fake(tmp_path, "expired")
    with pytest.raises(ServiceError) as signed_out:
        asyncio.run(cli.analyze_with_cli(FILES, "x", cli=expired))
    assert signed_out.value.status_code == 503 and "new login file" in signed_out.value.detail
    slow, _ = fake(tmp_path, "slow")
    with pytest.raises(ServiceError) as late:
        asyncio.run(cli.analyze_with_cli(FILES, "x", cli=slow, seconds=2))
    assert late.value.status_code == 504
    with pytest.raises(ServiceError) as missing:
        cli.find_cli("no-such-cli-xyz")
    assert missing.value.status_code == 503


def test_the_cli_provider_is_off_unless_the_developer_turns_it_on(
    workspace, monkeypatch
):
    app, client = workspace
    setup(client)
    _, base = scanned(client, app)
    project_id = base.split("/")[3]
    url = f"/api/projects/{project_id}/analysis/run"
    body = {"prompt": "How many rows?", "file_ids": ["f1"], "model": "cli:claude"}
    monkeypatch.setenv("ANALYSIS_AI_ENABLED", "true")
    monkeypatch.delenv("ANALYSIS_DEV_CLI", raising=False)
    assert client.post(url, json=body).status_code == 503

    monkeypatch.setenv("ANALYSIS_DEV_CLI", "true")
    seen = {}

    async def fake_analysis(files, prompt, deal=None, model=None, **kw):
        seen.update(
            files=[name for name, _ in files], model=model, provider=kw.get("provider")
        )
        return Outcome({"title": "T"}, {"queries": 0}, [])

    monkeypatch.setattr(analysis_router, "analyze_with_cli", fake_analysis)
    done = client.post(url, json=body)
    assert done.status_code == 200, done.text
    assert done.json()["model"] == "Claude Code CLI (local)"
    assert seen == {"files": ["pallets.csv"], "model": None, "provider": "claude"}
    sonnet = client.post(url, json={**body, "model": "cli:claude:sonnet"})
    assert sonnet.status_code == 200 and seen["model"] == "sonnet"
    codex = client.post(url, json={**body, "model": "cli:codex"})
    assert codex.status_code == 200 and codex.json()["model"] == "Codex CLI (local)"
    assert seen["provider"] == "codex"


def test_status_tells_the_screen_what_is_available(workspace, monkeypatch):
    app, client = workspace
    setup(client)
    _, base = scanned(client, app)
    url = f"/api/projects/{base.split('/')[3]}/analysis/status"
    monkeypatch.delenv("ANALYSIS_AI_ENABLED", raising=False)
    monkeypatch.delenv("ANALYSIS_DEV_CLI", raising=False)
    assert client.get(url).json() == {"enabled": False, "models": []}
    monkeypatch.setenv("ANALYSIS_AI_ENABLED", "true")
    # Enabled, but no model connection and no CLI: nothing to run with.
    assert client.get(url).json() == {"enabled": False, "models": []}
    monkeypatch.setenv("ANALYSIS_DEV_CLI", "true")
    monkeypatch.setattr(cli.shutil, "which", lambda name: None)
    assert client.get(url).json() == {"enabled": False, "models": []}
    # Only the CLIs that are installed on this machine are offered.
    monkeypatch.setattr(
        cli.shutil, "which", lambda name: "/bin/x" if name != "claude" else None
    )
    only = client.get(url).json()
    assert only["enabled"] is True
    assert [(m["value"], m["connection_id"], m["default"]) for m in only["models"]] == [
        ("cli:codex", "cli:codex", False)
    ]
    monkeypatch.setattr(cli.shutil, "which", lambda name: "/bin/x")
    values = [m["value"] for m in client.get(url).json()["models"]]
    assert values == ["cli:claude", "cli:codex"]
