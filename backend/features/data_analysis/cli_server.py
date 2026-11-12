"""MCP server (stdio) that gives a coding-agent CLI exactly two tools: run_sql and submit_report.

Development only. The CLI is started with all of its own tools turned off, so the only things it can
do are query the loaded tables read-only and hand in a report that this server validates.
Usage: python -m backend.features.data_analysis.cli_server <workdir>
(workdir holds manifest.json and the files; result.json is written when a report is accepted.)
"""

import json
import sys
from pathlib import Path

from mcp.server.fastmcp import FastMCP

from backend.features.data_analysis.engine import Dataset
from backend.features.data_analysis.planner import Refused, Run, check_report, execute
from backend.features.data_analysis.report import Report


def build(workdir: Path) -> FastMCP:
    manifest = json.loads((workdir / "manifest.json").read_text(encoding="utf-8"))
    dataset = Dataset.from_files(
        [(m["name"], (workdir / m["path"]).read_bytes()) for m in manifest["files"]]
    )
    documents = workdir / "documents.txt"
    run = Run(
        dataset,
        documents=documents.read_text(encoding="utf-8") if documents.exists() else "",
    )
    server = FastMCP("cpg")

    @server.tool()
    def run_sql(sql: str, purpose: str) -> dict:
        """Run one read-only SELECT on the client tables and get its result.

        `purpose` says in plain words what you want to learn. You see the first 40 rows; the full
        result (up to 500 rows) is kept under the returned `query_id`, which the report refers to.
        """
        try:
            return execute(run, sql, purpose)
        except Refused as error:
            raise ValueError(str(error)) from None

    @server.tool()
    def submit_report(report: Report) -> str:
        """Hand in the finished report. It is checked against your queries; fix what it says."""
        try:
            data = check_report(run, report)
        except Refused as error:
            raise ValueError(str(error)) from None
        (workdir / "result.json").write_text(
            json.dumps(
                {"report": data, "steps": run.steps, "queries": len(run.queries)},
                default=str,
            ),
            encoding="utf-8",
        )
        return "Report accepted. Do not call any other tool; finish now."

    return server


if __name__ == "__main__":
    build(Path(sys.argv[1])).run("stdio")
