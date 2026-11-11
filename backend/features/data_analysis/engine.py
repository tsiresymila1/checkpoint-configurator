"""A small read-only SQL engine over the tables of client files.

The planner (a model) writes SQL; this module runs it on the real data, so every figure of a report is
computed here and none comes from the model. Tables live in an in-memory SQLite database that is made
read-only after loading, restricted by an authorizer to SELECT, and limited in time and result size.
"""

import datetime as dt
import re
import sqlite3
import time
from dataclasses import dataclass

from backend.core.errors import ServiceError
from backend.features.data_analysis.profile import classify, profile_column
from backend.features.data_analysis.tables import Table, read_tables

MAX_SQL_LENGTH = 8000
MAX_RESULT_ROWS = 500
QUERY_SECONDS = 8
TYPE_SAMPLE = 3000
SQL_TYPES = {"integer": "INTEGER", "number": "REAL"}
ALLOWED_ACTIONS = {
    sqlite3.SQLITE_SELECT,
    sqlite3.SQLITE_READ,
    sqlite3.SQLITE_FUNCTION,
    sqlite3.SQLITE_RECURSIVE,
}


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.casefold()).strip("_")[:30] or "table"


def column_kind(name: str, values: list) -> str:
    """integer, number, date, boolean or text, judged on an even sample of the column."""
    step = max(1, len(values) // TYPE_SAMPLE)
    kind = profile_column(name, values[::step], False)["type"]
    return kind if kind in ("integer", "number", "date", "boolean") else "text"


def to_sql(value, kind: str):
    """One cell as an SQLite value of the column's type (None when it cannot be read as such)."""
    if value in (None, ""):
        return None
    if kind in ("integer", "number"):
        if isinstance(value, bool):
            return int(value)
        if isinstance(value, (int, float)):
            number = float(value)
        else:
            category, parsed = classify(value)
            if category not in ("integer", "number"):
                return None
            number = parsed
        return int(number) if kind == "integer" and number == int(number) else number
    if kind == "date":
        if isinstance(value, dt.datetime):
            return value.replace(microsecond=0).isoformat(sep=" ")
        return value.isoformat() if isinstance(value, dt.date) else str(value)
    if kind == "boolean":
        return int(bool(value)) if isinstance(value, bool) else None
    return str(value)


def authorizer(action, *_):
    return sqlite3.SQLITE_OK if action in ALLOWED_ACTIONS else sqlite3.SQLITE_DENY


@dataclass
class Loaded:
    sql_name: str
    file: str
    sheet: str
    rows: int
    columns: list[dict]
    notes: list[str]


class Dataset:
    """The tables of several files, queryable with read-only SQL."""

    def __init__(self):
        self.db = sqlite3.connect(":memory:", check_same_thread=False)
        self.tables: list[Loaded] = []
        self.sealed = False

    @classmethod
    def from_files(cls, files: list[tuple[str, bytes]]) -> "Dataset":
        dataset = cls()
        for number, (name, data) in enumerate(files, 1):
            for table in read_tables(name, data):
                dataset.add(f"f{number}_{slug(table.name)}", name, table)
        dataset.seal()
        return dataset

    def add(self, sql_name: str, file: str, table: Table) -> None:
        if self.sealed:
            raise ServiceError(500, "The dataset is already sealed.")
        if any(t.sql_name == sql_name for t in self.tables):
            sql_name = f"{sql_name}_{len(self.tables) + 1}"
        columns = []
        for index, name in enumerate(table.header):
            kind = column_kind(name, [row[index] for row in table.rows])
            columns.append({"name": name, "type": kind})
        quoted = ", ".join(
            '"' + c["name"].replace('"', '""') + '" ' + SQL_TYPES.get(c["type"], "TEXT")
            for c in columns
        )
        self.db.execute(f'CREATE TABLE "{sql_name}" ({quoted})')
        marks = ", ".join("?" * len(columns))
        self.db.executemany(
            f'INSERT INTO "{sql_name}" VALUES ({marks})',
            (
                [to_sql(row[i], c["type"]) for i, c in enumerate(columns)]
                for row in table.rows
            ),
        )
        self.tables.append(
            Loaded(sql_name, file, table.name, len(table.rows), columns, table.notes)
        )

    def seal(self) -> None:
        self.db.commit()
        self.db.execute("PRAGMA query_only = ON")
        self.db.set_authorizer(authorizer)
        self.sealed = True

    def schema(self) -> list[dict]:
        """What a planner needs to write SQL: tables and typed columns, never cell values."""
        return [
            {
                "table": t.sql_name,
                "file": t.file,
                "sheet": t.sheet,
                "rows": t.rows,
                "columns": t.columns,
                "notes": t.notes,
            }
            for t in self.tables
        ]

    def query(self, sql: str) -> dict:
        text = sql.strip().rstrip(";").strip()
        if not text or len(text) > MAX_SQL_LENGTH:
            raise ServiceError(422, "The query is empty or too long.")
        if not re.match(r"^(select|with)\b", text, re.IGNORECASE):
            raise ServiceError(422, "Only SELECT queries are allowed.")
        deadline = time.monotonic() + QUERY_SECONDS
        self.db.set_progress_handler(lambda: int(time.monotonic() > deadline), 20000)
        started = time.monotonic()
        try:
            cursor = self.db.execute(text)
            names = [d[0] for d in cursor.description or []]
            rows = cursor.fetchmany(MAX_RESULT_ROWS + 1)
        except sqlite3.OperationalError as error:
            message = str(error)
            if "interrupted" in message:
                raise ServiceError(
                    422, "The query took too long and was stopped."
                ) from None
            raise ServiceError(422, f"The query failed: {message}") from None
        except sqlite3.DatabaseError as error:
            denied = "not authorized" in str(error)
            raise ServiceError(
                422,
                "That operation is not allowed."
                if denied
                else f"The query failed: {error}",
            ) from None
        finally:
            self.db.set_progress_handler(None, 0)
        return {
            "columns": names,
            "rows": [list(r) for r in rows[:MAX_RESULT_ROWS]],
            "truncated": len(rows) > MAX_RESULT_ROWS,
            "ms": round((time.monotonic() - started) * 1000),
        }

    def close(self) -> None:
        self.db.close()
