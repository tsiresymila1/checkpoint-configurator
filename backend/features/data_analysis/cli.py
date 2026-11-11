"""Development adapter: run the analysis with a coding-agent CLI (Claude Code) instead of an API key.

It uses the developer's own CLI login on their own machine, so it is meant for trying the prompt
locally and is never enabled on a shared server (see ANALYSIS_DEV_CLI in the router). The CLI is
started with every built-in tool disabled; its only tools are the two of `cli_server`.
"""

import asyncio
import json
import shutil
import sys
import tempfile
from pathlib import Path

from backend.core.config import ROOT
from backend.core.errors import ServiceError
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


def cli_model(name: str) -> str | None:
    """The model part of "cli:claude" / "cli:claude:sonnet" (None keeps the CLI's own default)."""
    rest = name.removeprefix("cli:").removeprefix("claude")
    return rest.removeprefix(":") or None


def write_workdir(workdir: Path, files: list[tuple[str, bytes]]) -> Path:
    """Files, manifest and the MCP config that starts cli_server on them."""
    manifest = []
    (workdir / "files").mkdir()
    for number, (name, data) in enumerate(files, 1):
        path = f"files/{number}"
        (workdir / path).write_bytes(data)
        manifest.append({"name": name, "path": path})
    (workdir / "manifest.json").write_text(json.dumps({"files": manifest}))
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


async def analyze_with_cli(
    files: list[tuple[str, bytes]],
    request: str,
    deal: dict | None = None,
    cli: list[str] | None = None,
    model: str | None = None,
    budget: float = MAX_BUDGET_USD,
    seconds: int = RUN_SECONDS,
) -> Outcome:
    cli = cli or [find_cli()]
    workdir = Path(tempfile.mkdtemp(prefix="cpg-analysis-"))
    try:
        config = write_workdir(workdir, files)
        dataset = await asyncio.to_thread(Dataset.from_files, files)
        try:
            prompt = build_request(request, dataset.schema(), deal)
        finally:
            dataset.close()
        process = await asyncio.create_subprocess_exec(
            *command(cli, config, model, budget),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=workdir,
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
            hint = (out or err).decode("utf-8", "replace").strip()[-300:]
            raise ServiceError(
                502, "The CLI ended without handing in a report. " + hint
            )
        done = json.loads(result.read_text(encoding="utf-8"))
        return Outcome(
            report=done["report"],
            usage=usage_of(out.decode("utf-8", "replace"), done["queries"]),
            steps=done["steps"],
        )
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


def main(argv: list[str]) -> None:
    """python -m backend.features.data_analysis.cli "request" file [file ...]"""
    request, paths = argv[0], argv[1:]
    files = [(Path(p).name, Path(p).read_bytes()) for p in paths]
    outcome = asyncio.run(analyze_with_cli(files, request))
    print(json.dumps({"report": outcome.report, "usage": outcome.usage}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1:])
