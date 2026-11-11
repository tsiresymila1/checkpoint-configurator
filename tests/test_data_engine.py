"""XML .xls files, total rows, and the read-only SQL engine that computes every figure of a report."""

import pytest
from test_data_analysis import INVENTORY, xlsx

from backend.core.errors import ServiceError
from backend.features.data_analysis import engine
from backend.features.data_analysis.engine import Dataset
from backend.features.data_analysis.tables import read_tables

SS = "urn:schemas-microsoft-com:office:spreadsheet"


def spreadsheetml(rows, sheet="Report"):
    body = ""
    for row in rows:
        cells = ""
        for cell in row:
            if cell is None:
                cells += "<Cell/>"
            elif isinstance(cell, tuple):  # (type, text, index)
                kind, text, index = cell
                mark = f' ss:Index="{index}"' if index else ""
                cells += f'<Cell{mark}><Data ss:Type="{kind}">{text}</Data></Cell>'
            else:
                kind = "Number" if isinstance(cell, (int, float)) else "String"
                cells += f'<Cell><Data ss:Type="{kind}">{cell}</Data></Cell>'
        body += f"<Row>{cells}</Row>"
    return (
        f'<?xml version="1.0"?><Workbook xmlns="{SS}" xmlns:ss="{SS}">'
        f'<Worksheet ss:Name="{sheet}"><Table>{body}</Table></Worksheet></Workbook>'
    ).encode()


ORDERS = [
    ["Document Number", "Month of Date", "Item", "Quantity"],
    ["SO-1", "2026-01", "A", 10],
    ["SO-1", "2026-01", "B", 5],
    ["SO-2", "2026-02", "A", 2],
    ["Overall Total", None, None, 17],
]


def test_xls_saved_as_xml_is_read_with_types_gaps_and_dates():
    data = spreadsheetml(
        [
            ["Item", "Qty", "Received", "Note"],
            ["A", 12, ("DateTime", "2026-03-04T00:00:00.000", None), "x"],
            ["B", 7.5, ("DateTime", "2026-03-05T13:30:00.000", None), None],
            [("String", "C", None), None, ("Number", "3", 4)],
        ]
    )
    (table,) = read_tables("stock.xls", data)
    assert table.name == "Report" and table.header == [
        "Item",
        "Qty",
        "Received",
        "Note",
    ]
    assert table.rows[0][:3] == ["A", 12, __import__("datetime").date(2026, 3, 4)]
    assert table.rows[1][1] == 7.5 and table.rows[1][2].hour == 13
    assert table.rows[2] == ["C", None, None, 3]


def test_xls_formats_are_told_apart_and_unsafe_ones_refused():
    with pytest.raises(ServiceError) as old:
        read_tables("old.xls", bytes.fromhex("d0cf11e0a1b11ae1") + b"\0" * 64)
    assert old.value.status_code == 415 and "xlsx" in old.value.detail
    # An .xls that is really an .xlsx still opens.
    assert (
        read_tables("real.xls", xlsx({"Inventory": INVENTORY}))[0].name == "Inventory"
    )
    with pytest.raises(ServiceError):
        read_tables("junk.xls", b"hello")
    with pytest.raises(ServiceError):
        read_tables(
            "bomb.xls",
            b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><Workbook/>',
        )


def test_total_rows_at_the_end_are_left_out_and_noted():
    (table,) = read_tables("orders.xls", spreadsheetml(ORDERS))
    assert len(table.rows) == 3
    assert "1 total row(s)" in table.notes[0]
    # A "Total" in the middle of the data, or a product called Total..., is data.
    middle = ORDERS[:2] + [["Total", None, None, 1]] + ORDERS[2:4]
    (kept,) = read_tables("orders.xls", spreadsheetml(middle))
    assert len(kept.rows) == 4


def files():
    return [
        ("orders.xls", spreadsheetml(ORDERS)),
        ("stock.csv", b"sku;qty;price\nA;1,200;3.5\nB;300;x\nC;;1\n"),
    ]


def test_dataset_loads_every_sheet_with_typed_columns_and_hides_values():
    dataset = Dataset.from_files(files())
    schema = dataset.schema()
    assert [t["table"] for t in schema] == ["f1_report", "f2_stock_csv"]
    assert schema[0]["rows"] == 3 and schema[1]["rows"] == 3
    types = {c["name"]: c["type"] for c in schema[1]["columns"]}
    assert types["qty"] == "integer" and types["sku"] == "text"
    assert "SO-1" not in str(schema)
    # Text that reads as a number is a number; unreadable cells are empty, not errors.
    result = dataset.query("SELECT SUM(qty), COUNT(qty), SUM(price) FROM f2_stock_csv")
    assert result["rows"] == [[1500, 2, 4.5]]


def test_dataset_computes_aggregates_on_real_cells():
    dataset = Dataset.from_files(files())
    result = dataset.query(
        'SELECT "Month of Date" AS month, COUNT(DISTINCT "Document Number") AS orders, '
        "SUM(Quantity) AS units FROM f1_report GROUP BY 1 ORDER BY 1"
    )
    assert result["columns"] == ["month", "orders", "units"]
    assert result["rows"] == [["2026-01", 1, 15], ["2026-02", 1, 2]]
    assert result["truncated"] is False and result["ms"] >= 0


@pytest.mark.parametrize(
    "sql",
    [
        "DROP TABLE f1_report",
        "DELETE FROM f1_report",
        "INSERT INTO f1_report VALUES ('x','y','z',1)",
        "UPDATE f1_report SET Quantity = 0",
        "CREATE TABLE evil (a)",
        "ATTACH DATABASE 'x.db' AS x",
        "PRAGMA writable_schema = ON",
        "SELECT 1; DROP TABLE f1_report",
        "",
        "SELECT 1 " + "-- " + "x" * 9000,
    ],
)
def test_only_one_read_query_is_ever_run(sql):
    dataset = Dataset.from_files(files())
    with pytest.raises(ServiceError) as refused:
        dataset.query(sql)
    assert refused.value.status_code == 422
    # Nothing changed.
    assert dataset.query("SELECT COUNT(*) FROM f1_report")["rows"] == [[3]]


def test_a_with_query_that_writes_is_still_refused():
    dataset = Dataset.from_files(files())
    with pytest.raises(ServiceError):
        dataset.query(
            "WITH x AS (SELECT 1) INSERT INTO f1_report SELECT * FROM f1_report"
        )
    with pytest.raises(ServiceError):
        dataset.query("SELECT load_extension('x')")


def test_long_queries_are_stopped_and_big_results_are_cut(monkeypatch):
    monkeypatch.setattr(engine, "QUERY_SECONDS", 0.3)
    dataset = Dataset.from_files(files())
    with pytest.raises(ServiceError) as slow:
        dataset.query(
            "WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c) SELECT COUNT(*) FROM c"
        )
    assert "too long" in slow.value.detail
    monkeypatch.setattr(engine, "MAX_RESULT_ROWS", 2)
    cut = dataset.query("SELECT * FROM f1_report")
    assert len(cut["rows"]) == 2 and cut["truncated"] is True
    # The dataset stays usable after a stopped query.
    assert dataset.query("SELECT 1")["rows"] == [[1]]


def test_column_names_with_quotes_and_duplicates_load():
    data = spreadsheetml([['He said "hi"', "Qty", "Qty"], ["a", 1, 2]])
    dataset = Dataset.from_files([("q.xls", data)])
    names = [c["name"] for c in dataset.schema()[0]["columns"]]
    assert names == ['He said "hi"', "Qty", "Qty (2)"]
    assert dataset.query('SELECT "He said ""hi""" FROM f1_report')["rows"] == [["a"]]
