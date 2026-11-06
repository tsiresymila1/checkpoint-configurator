"""Deal lookup, Client Data scan and file access for projects created from Zoho."""

import asyncio
import base64
import io
import zipfile

import pytest
from jsonschema import Draft202012Validator
from test_auth import MEMBER, setup
from test_auth import workspace as workspace  # noqa: PLC0414

from backend.core.errors import ServiceError
from backend.features.chat.mcp_client import McpGateway
from backend.features.projects import workdrive
from backend.features.projects.zoho import ZohoReader, deal_hints

LINK = "https://workdrive.zoho.com/team0123456789abcdef/teams/team0123456789abcdef/ws/root0123456789abcdef/folders/files"
DESCRIPTION = (
    "<div>Deal Name:&nbsp;MGM Hardware Phase 2<br />Deal Number:&nbsp;D-0520</div>"
    "<div>Account Name:&nbsp;Ento System<br />Contact Name:&nbsp;Someone</div>"
)
PROJECT = "D-0520 - Ento System - MGM Hardware Phase 2"
ROOT = "root0123456789abcdef"


def string_properties(*names):
    return {n: {"type": "string"} for n in names}


def schema(path=None, query=None, required_query=()):
    props = {}
    if path:
        props["path_variables"] = {
            "type": "object",
            "properties": string_properties(*path),
            "required": list(path),
        }
    props["query_params"] = {
        "type": "object",
        "properties": query or {},
        "required": list(required_query),
    }
    return {
        "type": "object",
        "properties": props,
        "required": ["path_variables"] if path else [],
    }


TOOLS = {
    "ZohoProjects_get_portals": schema(),
    "ZohoProjects_get_projects_list": schema(
        ["portal_id"], {"page": {"type": "integer"}, "per_page": {"type": "integer"}}
    ),
    "ZohoProjects_get_project_detail": schema(["portal_id", "project_id"]),
    "ZohoCRM_getDealsRecords": schema(
        None,
        {
            "fields": {"type": "string"},
            "per_page": {"type": "integer"},
            "filters": {"type": "object"},
        },
        ["fields"],
    ),
    "ZohoWorkdrive_Get_File_List": schema(
        ["folder_id"],
        {
            "fields[files]": {"type": "string"},
            "filter[type]": {"type": "string"},
            "page[limit]": {"type": "string"},
            "page[offset]": {"type": "string"},
        },
    ),
    "ZohoWorkdrive_Download_Server_File": schema(["resource_id"]),
}


class Drive:
    """A fake Zoho MCP server with a CRM, Zoho Projects and a WorkDrive tree."""

    read_only = staticmethod(McpGateway.read_only)

    def __init__(self):
        self.calls = []
        self.deals = [
            {
                "id": "9001",
                "Deal_Name": "MGM Hardware Phase 2",
                "Pipeline": "Warehouse Automation",
                "Stage": "QUOTE",
                "Account_Name": {"name": "Ento System"},
                "Owner": {"name": "Talal"},
            }
        ]
        self.description = DESCRIPTION
        self.tree = {
            ROOT: ([("p-wa", "Warehouse Automation"), ("p-cs", "Consulting")], []),
            "p-wa": ([("proj", PROJECT), ("other", "D-0999 - X - Y")], []),
            "p-cs": ([], []),
            "proj": ([("cd", "Client Data"), ("sales", "Sales")], []),
            "cd": ([("inv", "Inventory - SKU"), ("rfq", "RFQ")], [("f0", "notes.txt")]),
            "inv": ([("pal", "Pallet")], []),
            "pal": ([], [("f1", "pallets.csv"), ("f2", "sku.xlsx")]),
            "rfq": ([], [("f3", "rfq.pdf"), ("f4", "page.html")]),
            "sales": ([], []),
        }
        self.files = {
            "f0": b"hello",
            "f1": b"sku;qty\nA1;5\nB2;7\n",
            "f2": None,
            "f3": b"%PDF-1.6 fake",
            "f4": b"<script>alert(1)</script>",
        }
        self.too_big = set()

    async def tools(self, server, fresh=False):
        return [
            {
                "name": name,
                "annotations": {"readOnlyHint": True},
                "inputSchema": body,
            }
            for name, body in TOOLS.items()
        ]

    def ok(self, data):
        return {
            "isError": False,
            "content": {"structuredContent": {"status": "success", "data": data}},
        }, False

    async def call(self, user_id, server, name, arguments, **kwargs):
        assert kwargs.get("read_only_required") is True
        Draft202012Validator(TOOLS[name]).validate(arguments)
        self.calls.append((name, arguments))
        query = arguments.get("query_params", {})
        if name == "ZohoProjects_get_portals":
            return self.ok({"portals": [{"id": 100, "name": "Checkpoint"}]})
        if name == "ZohoProjects_get_projects_list":
            return self.ok({"projects": [{"id": 200, "name": PROJECT}]})
        if name == "ZohoProjects_get_project_detail":
            return self.ok(
                {
                    "id": "200",
                    "name": PROJECT,
                    "description": self.description,
                    "url": "https://projects.zoho.com/portal/x",
                }
            )
        if name == "ZohoCRM_getDealsRecords":
            wanted = query["filters"]["value"]
            return self.ok(
                {"data": [d for d in self.deals if d["Deal_Name"] == wanted]}
            )
        if name == "ZohoWorkdrive_Get_File_List":
            folders, files = self.tree[arguments["path_variables"]["folder_id"]]
            kind = query.get("filter[type]")
            items = folders if kind == "folder" else files
            start = int(query.get("page[offset]", 0))
            size = int(query.get("page[limit]", 50))
            return self.ok(
                {
                    "data": [
                        {"id": i, "attributes": {"name": n}}
                        for i, n in items[start : start + size]
                    ]
                }
            )
        if name == "ZohoWorkdrive_Download_Server_File":
            file_id = arguments["path_variables"]["resource_id"]
            if file_id in self.too_big:
                return {"isError": False, "truncated": True, "excerpt": ""}, False
            data = self.files[file_id]
            if data is None:
                data = make_xlsx()
            return self.ok({"url": "https://example", "content": b64(data)})
        raise AssertionError(name)


def b64(data):
    return base64.b64encode(data).decode()


def make_xlsx():
    main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as z:
        z.writestr(
            "xl/workbook.xml",
            f'<workbook xmlns="{main}" xmlns:r="{rel}"><sheets>'
            '<sheet name="Inventory" sheetId="1" r:id="rId1"/></sheets></workbook>',
        )
        z.writestr(
            "xl/_rels/workbook.xml.rels",
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
        )
        z.writestr(
            "xl/sharedStrings.xml",
            f'<sst xmlns="{main}"><si><t>SKU</t></si><si><t>Qty</t></si><si><t>A-1</t></si></sst>',
        )
        z.writestr(
            "xl/worksheets/sheet1.xml",
            f'<worksheet xmlns="{main}"><sheetData>'
            '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>'
            '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><v>42</v></c></row>'
            "</sheetData></worksheet>",
        )
    return buffer.getvalue()


def create(client, drive, app):
    app.state.chat_mcp = drive
    response = client.post(
        "/api/projects",
        json={"name": "x", "zoho": {"portal_id": "100", "project_id": "200"}},
    )
    assert response.status_code == 200, response.text
    return response.json()


def configure(client):
    result = client.put("/api/projects/sources/zoho/workdrive", json={"link": LINK})
    assert result.status_code == 200, result.text
    return result.json()


# --- Deal lookup -----------------------------------------------------------------


def test_deal_hints_read_description_and_fall_back_to_the_project_name():
    assert deal_hints("anything", DESCRIPTION) == {
        "deal_name": "MGM Hardware Phase 2",
        "number": "D-0520",
        "account": "Ento System",
    }
    assert deal_hints("D-0589 - Ya Ya Foods Corp. - Belleville Factory - SS", "") == {
        "number": "D-0589",
        "account": "Ya Ya Foods Corp.",
        "deal_name": "Belleville Factory - SS",
    }
    assert deal_hints("Software Department Projects", "") == {}


def test_creating_from_zoho_links_the_crm_deal_and_its_pipeline(workspace):
    app, client = workspace
    setup(client)
    project = create(client, Drive(), app)
    link = project["zoho_link"]
    assert link["deal"] == {
        "id": "9001",
        "name": "MGM Hardware Phase 2",
        "number": "D-0520",
        "pipeline": "Warehouse Automation",
        "stage": "QUOTE",
        "account": "Ento System",
        "owner": "Talal",
    }
    assert link["crm_deals"][0]["id"] == "9001"
    assert link["issues"] == []


def test_ambiguous_or_mismatched_deals_are_never_guessed(workspace):
    app, client = workspace
    setup(client)
    drive = Drive()
    drive.deals.append({**drive.deals[0], "id": "9002"})
    link = create(client, drive, app)["zoho_link"]
    assert link["deal"] is None and "Several CRM deals" in link["issues"][0]
    other = Drive()
    other.deals[0]["Account_Name"] = {"name": "Another company"}
    link = create(client, other, app)["zoho_link"]
    assert link["deal"] is None and "No CRM deal matches" in link["issues"][0]


# --- Settings --------------------------------------------------------------------


def test_workdrive_link_is_parsed_validated_and_admin_only(workspace):
    app, client = workspace
    setup(client)
    assert client.get("/api/projects/sources/zoho/workdrive").json() == {}
    assert configure(client) == {
        "team_id": "team0123456789abcdef",
        "root_id": "root0123456789abcdef",
    }
    bad = client.put("/api/projects/sources/zoho/workdrive", json={"link": "nope"})
    assert bad.status_code == 422
    client.post("/api/users", json={**MEMBER, "tools": ["pallet", "chat"]})
    app.state.chat_mcp = Drive()
    pipelines = client.post("/api/projects/sources/zoho/workdrive/test").json()
    assert pipelines == {
        "ok": True,
        "pipelines": ["Warehouse Automation", "Consulting"],
    }
    with client.__class__(app, headers=client.headers) as member:
        assert member.post("/api/auth/login", json=MEMBER).status_code == 200
        assert member.get("/api/projects/sources/zoho/workdrive").status_code == 403
        assert (
            member.put(
                "/api/projects/sources/zoho/workdrive", json={"link": LINK}
            ).status_code
            == 403
        )


# --- Scan ------------------------------------------------------------------------


def test_scan_needs_the_root_folder_and_a_deal(workspace):
    app, client = workspace
    setup(client)
    drive = Drive()
    project = create(client, drive, app)
    url = f"/api/projects/{project['id']}/zoho/client-data/refresh"
    assert client.post(url).status_code == 409
    configure(client)
    deals, drive.deals = drive.deals, []
    unlinked = create(client, drive, app)
    scan = f"/api/projects/{unlinked['id']}/zoho/client-data/refresh"
    response = client.post(scan)
    assert response.status_code == 409 and "CRM deal" in response.json()["detail"]
    assert "No CRM deal matches" in response.json()["detail"]
    # The deal exists in the CRM later: scanning finds it itself, no separate reload needed.
    drive.deals = deals
    assert client.post(scan).status_code == 200
    saved = client.get(f"/api/projects/{unlinked['id']}").json()["zoho_link"]
    assert saved["deal"]["number"] == "D-0520" and saved["client_data"]["status"]


def test_scan_follows_pipeline_project_and_client_data_and_is_stored(workspace):
    app, client = workspace
    setup(client)
    drive = Drive()
    project = create(client, drive, app)
    configure(client)
    base = f"/api/projects/{project['id']}/zoho/client-data"
    assert client.get(base).json() is None
    scan = client.post(base + "/refresh").json()
    assert scan["status"] == "found"
    assert scan["path"] == ["Warehouse Automation", PROJECT, "Client Data"]
    assert [f["path"] for f in scan["folders"]] == [
        "Inventory - SKU",
        "Inventory - SKU/Pallet",
        "RFQ",
    ]
    assert [(f["folder"], f["name"], f["ext"]) for f in scan["files"]] == [
        ("", "notes.txt", "txt"),
        ("Inventory - SKU/Pallet", "pallets.csv", "csv"),
        ("Inventory - SKU/Pallet", "sku.xlsx", "xlsx"),
        ("RFQ", "page.html", "html"),
        ("RFQ", "rfq.pdf", "pdf"),
    ]
    assert client.get(base).json() == scan
    # A normal project refresh keeps the last scan.
    refreshed = client.post(f"/api/projects/{project['id']}/zoho/refresh").json()
    assert refreshed["client_data"] == scan
    assert refreshed["deal"]["pipeline"] == "Warehouse Automation"


def test_missing_client_data_or_project_folder_is_a_state_not_an_error(workspace):
    app, client = workspace
    setup(client)
    drive = Drive()
    project = create(client, drive, app)
    configure(client)
    url = f"/api/projects/{project['id']}/zoho/client-data/refresh"
    drive.tree["proj"] = ([("sales", "Sales")], [])
    workdrive._listing_cache.clear()
    scan = client.post(url).json()
    assert scan["status"] == "no_client_data" and scan["files"] == []
    drive.tree["p-wa"] = ([("other", "D-0999 - X - Y")], [])
    workdrive._listing_cache.clear()
    assert client.post(url).json()["status"] == "project_missing"
    drive.tree["p-wa"] = ([("a", PROJECT), ("b", PROJECT.upper())], [])
    workdrive._listing_cache.clear()
    assert client.post(url).json()["status"] == "ambiguous"
    drive.tree[ROOT] = ([("x", "Consulting")], [])
    workdrive._listing_cache.clear()
    assert client.post(url).json()["status"] == "pipeline_missing"


def test_project_folder_is_found_by_deal_number_when_the_name_differs(workspace):
    app, client = workspace
    setup(client)
    drive = Drive()
    project = create(client, drive, app)
    configure(client)
    drive.tree["p-wa"] = ([("proj", "D-0520 - Ento - MGM Phase 2 (renamed)")], [])
    workdrive._listing_cache.clear()
    scan = client.post(f"/api/projects/{project['id']}/zoho/client-data/refresh").json()
    assert scan["status"] == "found"
    drive.tree["p-wa"] = ([("proj", "D-05201 - something else")], [])
    workdrive._listing_cache.clear()
    scan = client.post(f"/api/projects/{project['id']}/zoho/client-data/refresh").json()
    assert scan["status"] == "project_missing"


def test_listing_follows_every_page_of_a_large_folder():
    drive = Drive()
    drive.tree["p-wa"] = ([(f"id{i}", f"D-{i:04d} - Name") for i in range(137)], [])
    workdrive._listing_cache.clear()
    reader = asyncio.run(ZohoReader.load(drive, "u"))
    found = asyncio.run(
        workdrive.Scanner(reader, ROOT, fresh=True).children("p-wa", "folder")
    )
    assert len(found) == 137 and len({i["id"] for i in found}) == 137


# --- File access -----------------------------------------------------------------


def scanned(client, app):
    drive = Drive()
    project = create(client, drive, app)
    configure(client)
    base = f"/api/projects/{project['id']}/zoho/client-data"
    client.post(base + "/refresh")
    return drive, base


def test_only_files_of_the_scan_can_be_read(workspace):
    app, client = workspace
    setup(client)
    drive, base = scanned(client, app)
    assert client.get(base + "/files/other-id/preview").status_code == 404
    assert client.get(base + "/files/other-id/download").status_code == 404
    assert not any(n == "ZohoWorkdrive_Download_Server_File" for n, _ in drive.calls)


def test_csv_xlsx_and_other_files_are_previewed(workspace):
    app, client = workspace
    setup(client)
    _, base = scanned(client, app)
    csv_preview = client.get(base + "/files/f1/preview").json()
    assert csv_preview["kind"] == "csv" and csv_preview["delimiter"] == ";"
    assert csv_preview["rows"] == [["sku", "qty"], ["A1", "5"], ["B2", "7"]]
    assert csv_preview["size"] == 18 and len(csv_preview["sha256"]) == 64
    xlsx = client.get(base + "/files/f2/preview").json()
    assert xlsx["kind"] == "xlsx"
    assert xlsx["sheets"][0] == {
        "name": "Inventory",
        "total_rows": 2,
        "rows": [["SKU", "Qty"], ["A-1", "", "42"]],
    }
    assert client.get(base + "/files/f3/preview").json()["kind"] == "other"


def test_download_returns_the_file_as_a_safe_attachment(workspace):
    app, client = workspace
    setup(client)
    _, base = scanned(client, app)
    pdf = client.get(base + "/files/f3/download")
    assert (
        pdf.content == b"%PDF-1.6 fake"
        and pdf.headers["content-type"] == "application/pdf"
    )
    assert "attachment" in pdf.headers["content-disposition"]
    assert pdf.headers["x-content-type-options"] == "nosniff"
    html = client.get(base + "/files/f4/download")
    assert html.headers["content-type"] == "application/octet-stream"


def test_oversized_files_are_refused_with_a_clear_message(workspace):
    app, client = workspace
    setup(client)
    drive, base = scanned(client, app)
    drive.too_big.add("f1")
    response = client.get(base + "/files/f1/preview")
    assert response.status_code == 413 and "larger than" in response.json()["detail"]


def test_client_data_needs_zoho_permission_and_project_access(workspace):
    app, client = workspace
    setup(client)
    _, base = scanned(client, app)
    client.post("/api/users", json={**MEMBER, "tools": ["pallet"]})
    with client.__class__(app, headers=client.headers) as member:
        assert member.post("/api/auth/login", json=MEMBER).status_code == 200
        assert member.get(base).status_code == 403
        assert member.get(base + "/files/f1/preview").status_code == 403


# --- Parsers ---------------------------------------------------------------------


def test_csv_preview_handles_windows_encodings_and_unsafe_xlsx_xml():
    data = "sku,désignation\nA1,Palette\n".encode("cp1252")
    assert workdrive.preview("x.csv", data)["rows"][1] == ["A1", "Palette"]
    bomb = io.BytesIO()
    with zipfile.ZipFile(bomb, "w") as z:
        z.writestr("xl/workbook.xml", '<!DOCTYPE x [<!ENTITY a "b">]><workbook/>')
    with pytest.raises(ServiceError):
        workdrive.preview("x.xlsx", bomb.getvalue())
    with pytest.raises(ServiceError):
        workdrive.preview("x.xlsx", b"not a zip")


def test_data_analysis_is_its_own_tool_assignment(workspace):
    """Chat alone does not open Client Data; the analysis tool does, for project members only."""
    app, client = workspace
    setup(client)
    _, base = scanned(client, app)
    project_id = base.split("/")[3]
    for index, (tools, expected) in enumerate(
        ((["chat"], 403), (["pallet", "configurator"], 403), (["analysis"], 200))
    ):
        email = f"member{index}@example.com"
        created = client.post(
            "/api/users", json={**MEMBER, "email": email, "tools": tools}
        )
        assert created.status_code == 200, created.text
        client.post(f"/api/projects/{project_id}/members", json={"email": email})
        with client.__class__(app, headers=client.headers) as member:
            login = {"email": email, "password": MEMBER["password"]}
            assert member.post("/api/auth/login", json=login).status_code == 200
            assert member.get(base).status_code == expected, tools
            if expected == 200:
                # Analysis does not grant the other Zoho abilities: refreshing needs Chat.
                assert (
                    member.post(f"/api/projects/{project_id}/zoho/refresh").status_code
                    == 403
                )
                assert member.get(base + "/files/f1/preview").status_code == 200
