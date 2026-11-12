"""Reading whole CSV/XLSX files and profiling their columns (the client formats are not fixed yet)."""

import datetime as dt
import io
import zipfile

import pytest
from test_auth import MEMBER, setup
from test_auth import workspace as workspace  # noqa: PLC0414
from test_client_data import scanned

from backend.core.errors import ServiceError
from backend.features.data_analysis.profile import profile_file
from backend.features.data_analysis.tables import read_tables

MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


def xlsx(sheets, date_styles=True, date1904=False):
    """sheets: {name: xml rows}. Style 1 and 2 are date formats, style 0 is General."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as z:
        sheet_tags = "".join(
            f'<sheet name="{n}" sheetId="{i + 1}" r:id="rId{i + 1}"/>'
            for i, n in enumerate(sheets)
        )
        flag = '<workbookPr date1904="1"/>' if date1904 else ""
        z.writestr(
            "xl/workbook.xml",
            f'<workbook xmlns="{MAIN}" xmlns:r="{REL}">{flag}<sheets>{sheet_tags}</sheets></workbook>',
        )
        rels = "".join(
            f'<Relationship Id="rId{i + 1}" Target="worksheets/sheet{i + 1}.xml"/>'
            for i in range(len(sheets))
        )
        z.writestr(
            "xl/_rels/workbook.xml.rels",
            f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{rels}</Relationships>',
        )
        styles = (
            f'<styleSheet xmlns="{MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>'
            '<cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>'
            if date_styles
            else f'<styleSheet xmlns="{MAIN}"><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="0"/><xf numFmtId="0"/></cellXfs></styleSheet>'
        )
        z.writestr("xl/styles.xml", styles)
        z.writestr(
            "xl/sharedStrings.xml",
            f'<sst xmlns="{MAIN}"><si><t>SKU</t></si><si><t>Received</t></si><si><t>Qty</t></si>'
            "<si><t>A-1</t></si><si><t>B-2</t></si></sst>",
        )
        for i, rows in enumerate(sheets.values()):
            z.writestr(
                f"xl/worksheets/sheet{i + 1}.xml",
                f'<worksheet xmlns="{MAIN}"><sheetData>{rows}</sheetData></worksheet>',
            )
    return buffer.getvalue()


INVENTORY = (
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>'
    '<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" s="1"><v>46000</v></c><c r="C2"><v>12</v></c></row>'
    '<row r="3"><c r="A3" t="s"><v>4</v></c><c r="B3" s="2"><v>46001.5</v></c><c r="C3"><v>7.5</v></c></row>'
    '<row r="4"><c r="A4" t="s"><v>3</v></c><c r="B4" s="1"><v>46002</v></c></row>'
)


def test_csv_is_read_whole_with_cleaned_headers():
    data = "SKU;Qty;;Qty\nA1;1,200;x;5\nB2;300;;6\n".encode("cp1252")
    (table,) = read_tables("stock.csv", data)
    assert table.header == ["SKU", "Qty", "Column 3", "Qty (2)"]
    assert len(table.rows) == 2 and table.rows[0][1] == "1,200"
    assert read_tables("empty.csv", b"\n\n") == []


def test_xlsx_values_dates_and_gaps_are_decoded():
    (table,) = read_tables("inv.xlsx", xlsx({"Inventory": INVENTORY}))
    assert table.name == "Inventory" and table.header == ["SKU", "Received", "Qty"]
    assert table.rows[0] == ["A-1", dt.date(2025, 12, 9), 12]
    assert table.rows[1] == ["B-2", dt.datetime(2025, 12, 10, 12, 0), 7.5]
    assert table.rows[2] == ["A-1", dt.date(2025, 12, 11), None]
    # Without date formats the same numbers stay numbers.
    (plain,) = read_tables(
        "inv.xlsx", xlsx({"Inventory": INVENTORY}, date_styles=False)
    )
    assert plain.rows[0][1] == 46000
    (mac,) = read_tables("mac.xlsx", xlsx({"Inventory": INVENTORY}, date1904=True))
    assert mac.rows[0][1] == dt.date(2029, 12, 10)


def test_every_sheet_becomes_a_table_and_blank_sheets_are_skipped():
    tables = read_tables(
        "two.xlsx", xlsx({"One": INVENTORY, "Blank": "", "Two": INVENTORY})
    )
    assert [t.name for t in tables] == ["One", "Two"]


def test_unsupported_and_unsafe_files_are_refused():
    with pytest.raises(ServiceError) as caught:
        read_tables("plan.pdf", b"%PDF")
    assert caught.value.status_code == 415
    with pytest.raises(ServiceError):
        read_tables("x.xlsx", b"not a zip")
    bomb = io.BytesIO()
    with zipfile.ZipFile(bomb, "w") as z:
        z.writestr("xl/workbook.xml", '<!DOCTYPE x [<!ENTITY a "b">]><workbook/>')
    with pytest.raises(ServiceError):
        read_tables("x.xlsx", bomb.getvalue())


def test_rows_are_capped(monkeypatch):
    from backend.features.data_analysis import tables

    monkeypatch.setattr(tables, "MAX_ROWS", 3)
    (table,) = tables.read_csv("big.csv", ("a\n" + "1\n" * 10).encode())
    assert table.truncated and len(table.rows) <= 4


def test_profile_types_statistics_and_no_values_by_default():
    csv = (
        b"sku,qty,received,flag,price,note\n"
        b'A1,5,2025-01-03,true,"1,200.50",hello\n'
        b"B2,7,2025-01-09,false,300,\n"
        b"A1,9,2025-02-01,true,10,world\n"
    )
    profile = profile_file("stock.csv", csv)
    assert profile["size"] == len(csv) and len(profile["sha256"]) == 64
    columns = {c["name"]: c for c in profile["tables"][0]["columns"]}
    assert columns["sku"]["type"] == "text" and columns["sku"]["distinct"] == 2
    assert columns["qty"]["type"] == "integer"
    assert columns["qty"]["min"] == 5 and columns["qty"]["max"] == 9
    assert (
        columns["received"]["type"] == "date"
        and columns["received"]["max"] == "2025-02-01"
    )
    assert columns["price"]["type"] == "number" and columns["price"]["max"] == 1200.5
    assert columns["note"]["nulls"] == 1
    assert "samples" not in str(profile) and "hello" not in str(profile)
    shown = profile_file("stock.csv", csv, samples=True)["tables"][0]["columns"][0]
    assert shown["samples"] == ["A1", "B2"]


def test_mixed_and_empty_columns_are_named_as_such():
    a, b = profile_file("m.csv", b"a,b\n1,\nx,\n2,\ny,\n")["tables"][0]["columns"]
    assert a["type"] == "mixed" and b["type"] == "empty"
    empty = profile_file("e.csv", b"a,b\n1,\n2,\n")["tables"][0]["columns"][1]
    assert empty["type"] == "empty" and empty["nulls"] == 2


# --- API -------------------------------------------------------------------------------------


def test_profile_endpoint_reads_scanned_files_only_and_needs_the_tool(workspace):
    app, client = workspace
    setup(client)
    _, base = scanned(client, app)
    project_id = base.split("/")[3]
    url = f"/api/projects/{project_id}/analysis/files/%s/profile"
    csv = client.get(url % "f1").json()
    assert csv["file"] == "pallets.csv"
    columns = csv["tables"][0]["columns"]
    assert [(c["name"], c["type"]) for c in columns] == [
        ("sku", "text"),
        ("qty", "integer"),
    ]
    assert client.get(url % "f2").json()["tables"][0]["name"] == "Inventory"
    assert client.get(url % "f3").status_code == 422  # a PDF, but not a readable one
    assert client.get(url % "missing").status_code == 404
    assert "samples" not in client.get(url % "f1").text
    with_samples = client.get((url % "f1") + "?samples=true").json()
    assert with_samples["tables"][0]["columns"][0]["samples"]
    for index, (tools, expected) in enumerate(((["chat"], 403), (["analysis"], 200))):
        email = f"profile{index}@example.com"
        client.post("/api/users", json={**MEMBER, "email": email, "tools": tools})
        client.post(f"/api/projects/{project_id}/members", json={"email": email})
        with client.__class__(app, headers=client.headers) as member:
            login = {"email": email, "password": MEMBER["password"]}
            member.post("/api/auth/login", json=login)
            assert member.get(url % "f1").status_code == expected
