"""Column profiles of a file: what a planner needs to know without seeing the data.

A profile holds names, types and statistics. Cell values are NOT included unless `samples=True`,
so the default profile is safe to hand to a model.
"""

import datetime as dt
import hashlib
import re

from backend.features.data_analysis.tables import Table, read_tables

DISTINCT_CAP = 1000
SAMPLES = 5
NUMBER_TEXT = re.compile(r"^[-+]?\$?\s?(\d{1,3}([, ]\d{3})+|\d+)(\.\d+)?$")
DATE_TEXT = re.compile(r"^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$")


def classify(value):
    """(category, parsed) of one non-empty cell."""
    if isinstance(value, bool):
        return "boolean", value
    if isinstance(value, int):
        return "integer", float(value)
    if isinstance(value, float):
        return "number", value
    if isinstance(value, (dt.date, dt.datetime)):
        return "date", value
    text = str(value).strip()
    if NUMBER_TEXT.match(text):
        try:
            number = float(re.sub(r"[$, ]", "", text))
            return ("number" if "." in text else "integer"), number
        except ValueError:
            pass
    if DATE_TEXT.match(text):
        return "date", text
    return "text", text


def iso(value) -> str:
    return value.isoformat() if hasattr(value, "isoformat") else str(value)


def profile_column(name: str, values: list, samples: bool) -> dict:
    present = [v for v in values if v not in (None, "")]
    result: dict = {"name": name, "nulls": len(values) - len(present)}
    if not present:
        return {**result, "type": "empty"}
    classes = [classify(v) for v in present]
    counts: dict[str, int] = {}
    for category, _ in classes:
        counts[category] = counts.get(category, 0) + 1
    numeric = counts.get("integer", 0) + counts.get("number", 0)
    shares = {
        "boolean": counts.get("boolean", 0),
        "date": counts.get("date", 0),
        "text": counts.get("text", 0),
        "number": numeric,
    }
    top, top_count = max(shares.items(), key=lambda item: item[1])
    if top_count / len(present) < 0.95:
        kind = "mixed"
    elif top == "number":
        kind = (
            "integer" if counts.get("integer", 0) == numeric and numeric else "number"
        )
        # Text such as "12" or "1,200" that parses as numbers is reported as numbers.
    else:
        kind = top
    result["type"] = kind
    distinct = {
        iso(parsed) if kind == "date" else parsed
        for _, parsed in classes[: DISTINCT_CAP * 5]
    }
    capped = len(distinct) > DISTINCT_CAP
    result["distinct"] = None if capped else len(distinct)
    result["distinct_capped"] = capped
    if not capped:
        result["unique"] = len(distinct) == len(present) == len(classes)
    if kind in ("integer", "number"):
        numbers = [p for c, p in classes if c in ("integer", "number")]
        result.update(
            min=min(numbers),
            max=max(numbers),
            mean=round(sum(numbers) / len(numbers), 4),
        )
    elif kind == "date":
        dates = sorted(iso(p) for c, p in classes if c == "date")
        result.update(min=dates[0], max=dates[-1])
    elif kind in ("text", "mixed"):
        result["max_length"] = max(len(str(v)) for v in present)
    if samples:
        result["samples"] = [
            str(v)[:40] for v in list(dict.fromkeys(present))[:SAMPLES]
        ]
    return result


def profile_table(table: Table, samples: bool = False) -> dict:
    columns = [
        profile_column(name, [row[i] for row in table.rows], samples)
        for i, name in enumerate(table.header)
    ]
    return {
        "name": table.name,
        "rows": len(table.rows),
        "truncated": table.truncated,
        "notes": table.notes,
        "columns": columns,
    }


def profile_file(name: str, data: bytes, samples: bool = False) -> dict:
    return {
        "file": name,
        "size": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "tables": [profile_table(t, samples) for t in read_tables(name, data)],
    }
