"""Development adapter: run the analysis with a coding-agent CLI (Claude Code) instead of an API key.

It uses the developer's own CLI login on their own machine, so it is meant for trying the prompt
locally and is never enabled on a shared server (see ANALYSIS_DEV_CLI in the router). The CLI is
started with every built-in tool disabled; its only tools are the two of `cli_server`.
"""

import asyncio
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path

from backend.core.config import ROOT
from backend.core.errors import ServiceError
from backend.features.data_analysis import cli_auth
from backend.features.data_analysis.documents import read_all, split
from backend.features.data_analysis.engine import Dataset
from backend.features.data_analysis.planner import Outcome
from backend.features.data_analysis.prompt import SYSTEM_PROMPT, build_request

TOOLS = ("mcp__cpg__run_sql", "mcp__cpg__submit_report")
RUN_SECONDS = 600
MAX_BUDGET_USD = 2.0
ADDENDUM = """

# Your tools
You have exactly two tools, from the "cpg" server: run_sql (to query the tables) and submit_report (to hand in the report; its argument is the report described above). Call submit_report once, when the report is ready. If it answers with an error, fix what it says and call it again. After it accepts the report, stop."""


def find_cli(name: str = "claude") -> str:
    path = shutil.which(name)
    if not path:
        raise ServiceError(503, f"The '{name}' command was not found on this machine.")
    return path


PROVIDERS = ("claude", "codex")


LABELS = {"claude": "Claude Code CLI (local)", "codex": "Codex CLI (local)"}


def available_clis() -> list[dict]:
    """The coding-agent CLIs installed on this machine, as options for the model picker."""
    return [
        {"value": f"cli:{name}", "label": LABELS[name]}
        for name in PROVIDERS
        if shutil.which(name)
    ]


def cli_provider(name: str | None) -> str:
    """Which CLI "cli:claude..." or "cli:codex..." asks for."""
    rest = (name or "").removeprefix("cli:")
    return next((p for p in PROVIDERS if rest.split(":")[0] == p), "claude")


def cli_model(name: str) -> str | None:
    """The model part of "cli:claude:sonnet" / "cli:codex:gpt-5" (None keeps the CLI's default)."""
    rest = name.removeprefix("cli:")
    head, _, model = rest.partition(":")
    return (model or None) if head in PROVIDERS else None


def write_workdir(
    workdir: Path, files: list[tuple[str, bytes]], documents: str = ""
) -> Path:
    """Files, manifest and the MCP config that starts cli_server on them."""
    manifest = []
    (workdir / "files").mkdir()
    for number, (name, data) in enumerate(files, 1):
        path = f"files/{number}"
        (workdir / path).write_bytes(data)
        manifest.append({"name": name, "path": path})
    (workdir / "manifest.json").write_text(json.dumps({"files": manifest}))
    if documents:
        # What a report may quote of the PDFs: cli_server checks the numbers of the text against it.
        (workdir / "documents.txt").write_text(documents, encoding="utf-8")
    config = workdir / "mcp.json"
    config.write_text(
        json.dumps(
            {
                "mcpServers": {
                    "cpg": {
                        "command": sys.executable,
                        "args": [
                            "-m",
                            "backend.features.data_analysis.cli_server",
                            str(workdir),
                        ],
                        "env": {"PYTHONPATH": str(ROOT)},
                    }
                }
            }
        )
    )
    return config


def command(
    cli: list[str], config: Path, model: str | None, budget: float
) -> list[str]:
    return [
        *cli,
        "-p",
        "--system-prompt",
        SYSTEM_PROMPT + ADDENDUM,
        "--mcp-config",
        str(config),
        "--strict-mcp-config",
        "--tools",
        "",
        "--allowedTools",
        ",".join(TOOLS),
        "--output-format",
        "json",
        "--no-session-persistence",
        "--disable-slash-commands",
        "--max-budget-usd",
        str(budget),
        *(["--model", model] if model else []),
    ]


def toml(value) -> str:
    """A TOML value for `codex -c key=value` (JSON strings and arrays are valid TOML)."""
    return json.dumps(value)


def codex_command(
    cli: list[str],
    workdir: Path,
    model: str | None,
    module: str | None = "backend.features.data_analysis.cli_server",
    server: str = "cpg",
    args: list[str] | None = None,
) -> list[str]:
    """Codex with its shell, web search, apps and browser tools switched off (it is also read-only
    in a folder that holds nothing but its own working files): its only tools are ours, those of the
    MCP server `module` (none when `module` is None)."""
    name = f"mcp_servers.{server}"
    tools = (
        [
            "-c",
            f"{name}.command={toml(sys.executable)}",
            "-c",
            f"{name}.args={toml(['-m', module, *(args if args is not None else [str(workdir)])])}",
            "-c",
            f"{name}.env={{PYTHONPATH={toml(str(ROOT))}}}",
            "-c",
            f'{name}.default_tools_approval_mode="approve"',
        ]
        if module
        else []
    )
    return [
        *cli,
        "exec",
        "--ephemeral",
        "--skip-git-repo-check",
        "--ignore-user-config",
        "--ignore-rules",
        "--json",
        "--disable",
        "shell_tool",
        "--disable",
        "unified_exec",
        "--disable",
        "apps",
        "--disable",
        "browser_use",
        "--disable",
        "computer_use",
        "--disable",
        "image_generation",
        "-c",
        'web_search="disabled"',
        "-s",
        "read-only",
        "-C",
        str(workdir),
        "-c",
        'approval_policy="never"',
        "-c",
        'cli_auth_credentials_store="file"',
        *tools,
        *(["-m", model] if model else []),
        "-",
    ]


def codex_usage(output: str, queries: int) -> dict:
    """Totals of the `turn.completed` events of codex --json (JSON lines)."""
    total = {"input": 0, "cached": 0, "output": 0, "turns": 0}
    for line in output.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if event.get("type") == "turn.completed":
            used = event.get("usage") or {}
            total["turns"] += 1
            total["input"] += used.get("input_tokens", 0)
            total["cached"] += used.get("cached_input_tokens", 0)
            total["output"] += used.get("output_tokens", 0)
    return {
        "requests": total["turns"],
        "input_tokens": total["input"] - total["cached"],
        "output_tokens": total["output"],
        "cache_read_tokens": total["cached"],
        "cache_write_tokens": 0,
        "cost_usd": None,
        "queries": queries,
    }


def usage_of(output: str, queries: int) -> dict:
    """Token and cost figures of the CLI's final JSON message (absent figures stay zero)."""
    try:
        final = json.loads(output)
    except ValueError:
        final = {}
    if isinstance(final, list):
        final = next((m for m in reversed(final) if m.get("type") == "result"), {})
    used = final.get("usage") or {}
    return {
        "requests": final.get("num_turns", 0),
        "input_tokens": used.get("input_tokens", 0),
        "output_tokens": used.get("output_tokens", 0),
        "cache_read_tokens": used.get("cache_read_input_tokens", 0),
        "cache_write_tokens": used.get("cache_creation_input_tokens", 0),
        "cost_usd": final.get("total_cost_usd"),
        "queries": queries,
    }


# What the CLIs answer when their login no longer works.
SIGNED_OUT = re.compile(
    r"failed to authenticate|oauth (?:session|token).{0,20}expired|authentication_error|please run /login",
    re.I,
)


async def analyze_with_cli(
    files: list[tuple[str, bytes]],
    request: str,
    deal: dict | None = None,
    cli: list[str] | None = None,
    model: str | None = None,
    budget: float = MAX_BUDGET_USD,
    seconds: int = RUN_SECONDS,
    provider: str = "claude",
    env: dict[str, str] | None = None,
) -> Outcome:
    cli = cli or [find_cli(provider)]
    workdir = Path(tempfile.mkdtemp(prefix="cpg-analysis-"))
    try:
        tables, pdfs = split(files)
        blocks = await asyncio.to_thread(read_all, pdfs)
        config = write_workdir(workdir, tables, "\n".join(blocks))
        dataset = await asyncio.to_thread(Dataset.from_files, tables)
        try:
            prompt = build_request(request, dataset.schema(), deal, documents=blocks)
        finally:
            dataset.close()
        if provider == "codex":
            # Codex has no system-prompt flag: the instructions lead the message instead.
            line = codex_command(cli, workdir, model)
            prompt = f"{SYSTEM_PROMPT}{ADDENDUM}\n\n# This task\n\n{prompt}"
        else:
            line = command(cli, config, model, budget)
        process = await asyncio.create_subprocess_exec(
            *line,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=workdir,
            env=env,
        )
        try:
            out, err = await asyncio.wait_for(
                process.communicate(prompt.encode()), seconds
            )
        except TimeoutError:
            process.kill()
            raise ServiceError(
                504, "The analysis took too long and was stopped."
            ) from None
        result = workdir / "result.json"
        if not result.exists():
            said = (out + b" " + err).decode("utf-8", "replace")
            if SIGNED_OUT.search(said):
                # The raw output of the CLI says nothing to the person: say what has to be done.
                raise ServiceError(503, cli_auth.EXPIRED)
            hint = (out or err).decode("utf-8", "replace").strip()[-300:]
            raise ServiceError(
                502, "The CLI ended without handing in a report. " + hint
            )
        done = json.loads(result.read_text(encoding="utf-8"))
        return Outcome(
            report=done["report"],
            usage=(codex_usage if provider == "codex" else usage_of)(
                out.decode("utf-8", "replace"), done["queries"]
            ),
            steps=done["steps"],
        )
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


def main(argv: list[str]) -> None:
    """python -m backend.features.data_analysis.cli "request" file [file ...]"""
    """... or: python -m ... --codex "request" file [file ...]"""
    provider = "codex" if argv[0] == "--codex" else "claude"
    if argv[0] == "--codex":
        argv = argv[1:]
    request, paths = argv[0], argv[1:]
    files = [(Path(p).name, Path(p).read_bytes()) for p in paths]
    outcome = asyncio.run(analyze_with_cli(files, request, provider=provider))
    print(json.dumps({"report": outcome.report, "usage": outcome.usage}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1:])
