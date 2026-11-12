"""Runs the model that plans an analysis: it writes SQL, the engine runs it, and a report comes out.

The model only chooses what to compute and how to present it. The numbers are the engine's.
"""

import asyncio
from dataclasses import dataclass, field

from pydantic_ai import Agent, ModelRetry, RunContext, UsageLimits

from backend.core.errors import ServiceError
from backend.features.data_analysis.engine import Dataset
from backend.features.data_analysis.prompt import SYSTEM_PROMPT, build_request
from backend.features.data_analysis.report import (
    QueryRecord,
    Report,
    ReportError,
    render_report,
)

MAX_QUERIES = 16
MODEL_ROWS = 40
RUN_SECONDS = 300
REQUEST_LIMIT = 30


@dataclass
class Run:
    """State of one analysis run: the data and the queries made so far."""

    dataset: Dataset
    queries: dict[str, QueryRecord] = field(default_factory=dict)
    steps: list[str] = field(default_factory=list)
    # The text of the client's PDFs given to the model: what a report may quote.
    documents: str = ""


def short(value):
    """What the model sees of a cell: floats rounded, long text cut."""
    if isinstance(value, float):
        return round(value, 4)
    return value[:80] if isinstance(value, str) else value


class Refused(Exception):
    """A query or report the model must fix; the message is written for the model."""


def execute(run: Run, sql: str, purpose: str) -> dict:
    """Run one query for the model and keep its full result under a new id (shared by every adapter)."""
    if len(run.queries) >= MAX_QUERIES:
        return {
            "error": f"Query limit reached ({MAX_QUERIES}). Write the report with what you have."
        }
    try:
        result = run.dataset.query(sql)
    except ServiceError as error:
        raise Refused(error.detail) from None
    query_id = f"q{len(run.queries) + 1}"
    run.queries[query_id] = QueryRecord(
        query_id,
        sql.strip(),
        purpose.strip()[:160],
        result["columns"],
        result["rows"],
        result["truncated"],
        result["ms"],
    )
    run.steps.append(purpose.strip()[:160])
    return {
        "query_id": query_id,
        "columns": result["columns"],
        "rows": [[short(v) for v in row] for row in result["rows"][:MODEL_ROWS]],
        "row_count": len(result["rows"]),
        "truncated": result["truncated"],
    }


def check_report(run: Run, report: Report) -> dict:
    """The rendered report, or Refused with what the model must fix."""
    # Without tables (PDFs only) there is nothing to query: the report quotes the documents.
    if not run.queries and (run.dataset.tables or not run.documents):
        raise Refused(
            "No query was run. Use run_sql to compute the figures before writing the report."
        )
    try:
        rendered = render_report(report, run.queries, run.documents)
    except ReportError as error:
        raise Refused(
            "The report points at data that does not exist:\n"
            f"{error}\nFix the blocks (query ids and column names must match a run_sql result)."
        ) from None
    if rendered.unverified:
        raise Refused(
            "These numbers in your text are not in any query result: "
            + ", ".join(rendered.unverified)
            + ". Run a query that computes them, or rewrite the text without them."
        )
    return rendered.data


def build_agent(model, instructions: str = SYSTEM_PROMPT) -> Agent:
    agent = Agent(
        model,
        name="cpg_data_analysis",
        instructions=instructions,
        deps_type=Run,
        output_type=Report,
        retries=2,
    )

    @agent.tool(retries=3)
    async def run_sql(ctx: RunContext[Run], sql: str, purpose: str) -> dict:
        """Run one read-only SELECT on the client tables and get its result.

        `purpose` says in plain words what you want to learn (shown to the user). You see the first
        40 rows; the full result (up to 500 rows) is kept under the returned `query_id`, which the
        report's blocks refer to.
        """
        try:
            return await asyncio.to_thread(execute, ctx.deps, sql, purpose)
        except Refused as error:
            raise ModelRetry(str(error)) from None

    @agent.output_validator
    async def validate_report(ctx: RunContext[Run], report: Report) -> Report:
        try:
            check_report(ctx.deps, report)
        except Refused as error:
            raise ModelRetry(str(error)) from None
        return report

    return agent


@dataclass
class Outcome:
    report: dict
    usage: dict
    steps: list[str]


async def analyze(
    model,
    dataset: Dataset,
    request: str,
    deal: dict | None = None,
    context_notes: list[str] | None = None,
    model_settings: dict | None = None,
    documents: list[str] | None = None,
) -> Outcome:
    """Plan, query and write the report; raises ServiceError when the model cannot deliver one."""
    run = Run(dataset, documents="\n".join(documents or []))
    agent = build_agent(model)
    prompt = build_request(
        request, dataset.schema(), deal, context_notes, documents=documents
    )
    try:
        result = await asyncio.wait_for(
            agent.run(
                prompt,
                deps=run,
                model_settings=model_settings,
                usage_limits=UsageLimits(
                    request_limit=REQUEST_LIMIT, tool_calls_limit=MAX_QUERIES * 3
                ),
            ),
            RUN_SECONDS,
        )
    except TimeoutError:
        raise ServiceError(504, "The analysis took too long and was stopped.") from None
    except ServiceError:
        raise
    except Exception as error:  # noqa: BLE001 -- Provider errors can carry credentials; name the kind only.
        raise ServiceError(
            502,
            f"The analysis model could not finish ({type(error).__name__}). "
            "Try again, or ask for something narrower.",
        ) from None
    rendered = check_report(run, result.output)
    usage = result.usage
    return Outcome(
        report=rendered,
        usage={
            "requests": usage.requests,
            "input_tokens": usage.input_tokens,
            "output_tokens": usage.output_tokens,
            # Input tokens the provider served from its cache (billed at a fraction, or free).
            "cache_read_tokens": usage.cache_read_tokens,
            "cache_write_tokens": usage.cache_write_tokens,
            "queries": len(run.queries),
        },
        steps=run.steps,
    )
