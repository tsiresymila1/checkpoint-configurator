"""The report a model may write, and how it becomes figures.

A model never types a figure into a block: a KPI, chart or table points at a query it ran
(`query`, `column`), and the server fills in the numbers from that query's result. The text a model
writes (summary, insights) is checked afterwards: every number in it must exist in some query result,
otherwise the model is told to rewrite it from computed figures.
"""

import re
from dataclasses import dataclass, field
from typing import Annotated, Literal

from pydantic import BaseModel, Field

QUERY_ID = r"^q\d{1,2}$"
MAX_POINTS = 60
TABLE_ROWS = 30


class Kpi(BaseModel):
    type: Literal["kpi"]
    label: str = Field(max_length=60)
    query: str = Field(pattern=QUERY_ID)
    column: str = Field(max_length=120)
    row: int = Field(default=0, ge=0, le=499)
    # integer / decimal: plain numbers; percent: the value is already 0-100; fraction: 0-1 shown as %.
    format: Literal["integer", "decimal", "percent", "fraction", "text"] = "integer"
    note: str = Field(default="", max_length=80)


class Series(BaseModel):
    column: str = Field(max_length=120)
    label: str = Field(default="", max_length=60)


class Chart(BaseModel):
    type: Literal["chart"]
    kind: Literal["bar", "stacked_bar", "line", "donut"]
    title: str = Field(max_length=90)
    # One sentence saying what the chart shows; numbers in it must come from the query.
    insight: str = Field(default="", max_length=220)
    query: str = Field(pattern=QUERY_ID)
    x: str = Field(max_length=120, description="Column holding the category or period.")
    series: list[Series] = Field(min_length=1, max_length=6)
    unit: str = Field(default="", max_length=30)


class Table(BaseModel):
    type: Literal["table"]
    title: str = Field(max_length=90)
    query: str = Field(pattern=QUERY_ID)
    columns: list[str] | None = Field(default=None, max_length=12)
    limit: int = Field(default=15, ge=1, le=TABLE_ROWS)


class Text(BaseModel):
    type: Literal["text"]
    heading: str = Field(default="", max_length=80)
    body: str = Field(max_length=700)


class Unavailable(BaseModel):
    """Something the request or the usual report would show, but the files cannot support."""

    type: Literal["unavailable"]
    what: str = Field(max_length=100)
    why: str = Field(max_length=220)


Block = Annotated[Kpi | Chart | Table | Text | Unavailable, Field(discriminator="type")]


class Question(BaseModel):
    """An interpretation the model had to assume and the user should confirm."""

    topic: str = Field(max_length=80)
    question: str = Field(max_length=240)
    assumed: str = Field(max_length=160)
    options: list[str] = Field(default_factory=list, max_length=5)


class Report(BaseModel):
    title: str = Field(max_length=100)
    language: Literal["en", "fr"]
    summary: str = Field(max_length=520)
    blocks: list[Block] = Field(min_length=1, max_length=14)
    assumptions: list[str] = Field(default_factory=list, max_length=8)
    questions: list[Question] = Field(default_factory=list, max_length=4)


@dataclass
class QueryRecord:
    id: str
    sql: str
    purpose: str
    columns: list[str]
    rows: list[list]
    truncated: bool
    ms: int

    def column(self, name: str) -> int:
        wanted = name.casefold()
        for index, column in enumerate(self.columns):
            if column == name or column.casefold() == wanted:
                return index
        raise ReportError(
            f"Query {self.id} has no column '{name}'. Its columns are: "
            + ", ".join(self.columns)
        )


class ReportError(Exception):
    """The report points at something that does not exist (a query, a column, a non-number)."""


@dataclass
class Rendered:
    data: dict
    unverified: list[str] = field(default_factory=list)


def number(value):
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    return None


def format_value(value, kind: str) -> str:
    if value is None:
        return "-"
    n = number(value)
    if kind == "text" or n is None:
        return str(value)
    if kind == "integer":
        return f"{round(n):,}"
    if kind == "decimal":
        return f"{n:,.1f}"
    if kind == "percent":
        return f"{n:,.1f}%"
    return f"{n * 100:,.1f}%"


def cell(query: QueryRecord, row: int, column: str):
    index = query.column(column)
    if row >= len(query.rows):
        raise ReportError(
            f"Query {query.id} has no row {row} ({len(query.rows)} rows)."
        )
    return query.rows[row][index]


def get_query(queries: dict[str, QueryRecord], query_id: str) -> QueryRecord:
    if query_id not in queries:
        raise ReportError(
            f"Query {query_id} does not exist. Run it with run_sql first; "
            f"queries so far: {', '.join(queries) or 'none'}."
        )
    return queries[query_id]


def render_block(block, queries: dict[str, QueryRecord]) -> dict:
    kind = block.type
    if kind == "kpi":
        value = cell(get_query(queries, block.query), block.row, block.column)
        if block.format != "text" and number(value) is None:
            raise ReportError(
                f"KPI '{block.label}': {block.query}.{block.column} is not a number."
            )
        return {
            "type": "kpi",
            "label": block.label,
            "value": format_value(value, block.format),
            "raw": value,
            "note": block.note,
            "query": block.query,
        }
    if kind == "chart":
        query = get_query(queries, block.query)
        x = query.column(block.x)
        if len(query.rows) > MAX_POINTS:
            raise ReportError(
                f"Chart '{block.title}' would have {len(query.rows)} points; "
                f"aggregate or LIMIT the query to at most {MAX_POINTS}."
            )
        series = []
        for item in block.series:
            index = query.column(item.column)
            values = [number(row[index]) for row in query.rows]
            if any(v is None for v in values) and any(v is not None for v in values):
                values = [0.0 if v is None else v for v in values]
            if not any(v is not None for v in values):
                raise ReportError(
                    f"Chart '{block.title}': {block.query}.{item.column} is not numeric."
                )
            series.append({"name": item.label or item.column, "values": values})
        return {
            "type": "chart",
            "kind": block.kind,
            "title": block.title,
            "insight": block.insight,
            "unit": block.unit,
            "categories": [
                str(row[x]) if row[x] is not None else "-" for row in query.rows
            ],
            "series": series,
            "query": block.query,
        }
    if kind == "table":
        query = get_query(queries, block.query)
        names = block.columns or query.columns
        indexes = [query.column(name) for name in names]
        return {
            "type": "table",
            "title": block.title,
            "head": [query.columns[i] for i in indexes],
            "rows": [
                [format_cell(row[i]) for i in indexes]
                for row in query.rows[: block.limit]
            ],
            "total_rows": len(query.rows),
            "query": block.query,
        }
    if kind == "text":
        return {"type": "text", "heading": block.heading, "body": block.body}
    return {"type": "unavailable", "what": block.what, "why": block.why}


def format_cell(value) -> str:
    n = number(value)
    if n is None:
        return "" if value is None else str(value)
    return f"{round(n):,}" if n == int(n) else f"{n:,.2f}"


# --- Numbers in the text must come from results ---------------------------------------------------

NUMBER = re.compile(r"\d{1,3}(?:[,   ]\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?")


def numbers_in(text: str) -> list[float]:
    found = []
    for raw in NUMBER.findall(text):
        cleaned = re.sub(r"[   ]", "", raw)
        if re.fullmatch(r"\d{1,3}(,\d{3})+(\.\d+)?", cleaned):
            cleaned = cleaned.replace(",", "")
        else:
            cleaned = cleaned.replace(",", ".")
        try:
            found.append(float(cleaned))
        except ValueError:
            continue
    return found


def known_values(queries: dict[str, QueryRecord], documents: str = "") -> list[float]:
    # Numbers a document states can be quoted (with its name and page): they are known too.
    values = numbers_in(documents)
    for query in queries.values():
        values.append(float(len(query.rows)))
        for row in query.rows:
            values.extend(float(v) for v in row if number(v) is not None)
    return values


def is_known(x: float, values: list[float]) -> bool:
    if x == int(x) and (x < 10 or 1900 <= x <= 2100):
        return True  # a count of items, a rank or a year in prose
    for v in values:
        for scale in (1, 100):
            for digits in (0, 1, 2):
                if round(v * scale, digits) == round(x, digits) and (
                    abs(v * scale - x) <= 0.5 * 10**-digits + 1e-9
                ):
                    return True
    return False


def unverified_numbers(
    texts: list[str], queries: dict[str, QueryRecord], documents: str = ""
) -> list[str]:
    values = known_values(queries, documents)
    missing: list[str] = []
    for text in texts:
        for x in numbers_in(text):
            label = f"{x:,.0f}" if x == int(x) else str(x)
            if not is_known(x, values) and label not in missing:
                missing.append(label)
    return missing


def render_report(
    report: Report, queries: dict[str, QueryRecord], documents: str = ""
) -> Rendered:
    problems = []
    blocks = []
    for number_, block in enumerate(report.blocks, 1):
        try:
            blocks.append(render_block(block, queries))
        except ReportError as error:
            problems.append(f"Block {number_} ({block.type}): {error}")
    if problems:
        raise ReportError("\n".join(problems))
    texts = [report.summary]
    texts += [b.insight for b in report.blocks if b.type == "chart"]
    texts += [b.body for b in report.blocks if b.type == "text"]
    texts += [b.note for b in report.blocks if b.type == "kpi"]
    missing = unverified_numbers(texts, queries, documents)
    data = {
        "title": report.title,
        "language": report.language,
        "summary": report.summary,
        "blocks": blocks,
        "assumptions": report.assumptions,
        "questions": [q.model_dump() for q in report.questions],
        "queries": [
            {
                "id": q.id,
                "purpose": q.purpose,
                "sql": q.sql,
                "columns": q.columns,
                "row_count": len(q.rows),
                "truncated": q.truncated,
                "ms": q.ms,
            }
            for q in queries.values()
        ],
    }
    return Rendered(data, missing)
