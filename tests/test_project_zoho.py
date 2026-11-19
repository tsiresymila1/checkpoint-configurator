import asyncio

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator
from test_auth import MEMBER, setup
from test_auth import workspace as workspace  # noqa: PLC0414

from backend.core.errors import ServiceError
from backend.features.chat.mcp_client import McpGateway
from backend.features.projects.zoho import ZohoReader, rows, safe_url, unpack

NAMES = {
    "portals": "ZohoProjects_get_portals",
    "projects": "ZohoProjects_get_projects",
    "project": "ZohoProjects_get_project_details",
    "deals": "ZohoProjects_get_crm_deals_associated_with_a_project",
    "folders": "ZohoProjects_get_project_team_folder_settings",
    "files": "ZohoWorkDrive_list_files_in_folder",
    "deal_search": "ZohoCRM_getDealsRecords",
}
DEAL = {
    "id": "5886157000053716011",
    "Deal_Name": "Racking installation Fransyl Ltee",
    "Stage": "QUOTE",
    "Pipeline": "Storage Solutions",
    "Account_Name": {"name": "Fransyl Ltee", "id": "5886157000053716006"},
    "Owner": {"name": "Calvin Sacroug", "id": "5886157000039247001"},
    "Zoho_Projects_ID": "201",
}
NUMBERED_PROJECT = {
    "id": 201,
    "name": "D-0021 - Fransyl Ltee - Racking installation Fransyl Ltee",
}


@pytest.fixture(autouse=True)
def forget_numbers():
    """The deal numbers are read once and kept for everybody: every test starts without them."""
    ZohoReader.numbers.update(items={}, at=0.0)
    ZohoReader.numbers.pop("task", None)


class Gateway:
    read_only = staticmethod(McpGateway.read_only)

    def __init__(self):
        self.calls = []
        self.missing = set()
        self.fail = set()
        self.wrong_id = False
        self.filters = False
        self.crm = False  # the CRM deals tool is only there when a test asks for it
        self.deal_by_ids = True  # the deals tool takes an `ids` argument
        self.numbered = False  # a Zoho Projects project is named "D-0021 - Account - Deal"
        self.list_all = False  # a deals call without `ids` nor id range lists the deals

    async def tools(self, server, fresh=False):
        assert server == "zoho"
        result = []
        for operation, name in NAMES.items():
            if operation in self.missing or (operation == "deal_search" and not self.crm):
                continue
            path = (
                {}
                if operation in ("portals", "deal_search")
                else {"portal_id": {"type": "string"}}
            )
            if operation in ("project", "deals", "folders"):
                path["project_id"] = {"type": "string"}
            if operation == "files":
                path = {"folder_id": {"type": "string"}}
            props = {
                "query_params": {
                    "type": "object",
                    "properties": {
                        "page": {"type": "integer"},
                        "per_page": {"type": "integer"},
                    },
                    "additionalProperties": False,
                }
            }
            if operation == "projects" and self.filters:
                props["query_params"]["properties"]["filter"] = {"type": "string"}
            if operation == "deal_search":
                more = {
                    "fields": {"type": "string"},
                    "filters": {"type": "object"},
                    "sort_by": {"type": "string"},
                    "sort_order": {"type": "string"},
                }
                if self.deal_by_ids:
                    more["ids"] = {"type": "string"}
                props["query_params"]["properties"].update(more)
            required = []
            if path:
                props["path_variables"] = {
                    "type": "object",
                    "properties": path,
                    "required": list(path),
                    "additionalProperties": False,
                }
                required.append("path_variables")
            result.append(
                {
                    "name": name,
                    "annotations": {"readOnlyHint": True},
                    "inputSchema": {
                        "type": "object",
                        "properties": props,
                        "required": required,
                        "additionalProperties": False,
                    },
                }
            )
        return result

    async def call(self, user_id, server, name, arguments, **kwargs):
        assert kwargs.get("read_only_required") is True
        tool = next(t for t in await self.tools(server) if t["name"] == name)
        Draft202012Validator(tool["inputSchema"]).validate(arguments)
        operation = next(k for k, v in NAMES.items() if v == name)
        self.calls.append((user_id, operation, arguments, kwargs))
        if operation in self.fail:
            raise ServiceError(502, "Temporary MCP failure.")
        if operation == "deal_search":
            query = arguments.get("query_params", {})
            wanted = query.get("ids")
            filters = query.get("filters") or {}
            between = filters.get("value") if filters.get("comparator") == "between" else None
            # Without `ids` or an id range the tool returns some other deals, not this one.
            shown = [DEAL] if wanted == DEAL["id"] or (self.list_all and not between) else []
            if between and between[0] <= DEAL["id"] <= between[1]:
                shown = [DEAL]
            return {
                "isError": False,
                "content": {
                    "structuredContent": {
                        "status": "success",
                        "data": {"data": shown, "info": {"more_records": False}},
                    }
                },
            }, False
        data = {
            "portals": {"portals": [{"id": 100, "name": "Checkpoint"}]},
            "projects": {
                "projects": [{"id": 200, "name": "Distribution centre"}]
                + ([NUMBERED_PROJECT] if self.numbered else []),
                "page_info": {
                    "has_next_page": arguments.get("query_params", {}).get("page", 1)
                    == 1
                },
            },
            "project": {
                "id": "999" if self.wrong_id else "200",
                "name": "Distribution centre",
                "url": "https://projects.zoho.com/portal/checkpoint",
            },
            "deals": {"deals": [{"id": "900", "name": "Rack deal"}]},
            "folders": {
                "documents": {
                    "team_folders": [
                        {"workdrive_folder_id": "folder-A", "name": "Project files"}
                    ],
                    "folders": [
                        {"workdrive_folder_id": "folder-A", "name": "Project files"}
                    ],
                }
            },
            "files": {
                "data": [
                    {
                        "id": "f-1",
                        "attributes": {
                            "name": "Plan.pdf",
                            "permalink": "https://workdrive.zoho.com/file/f-1",
                        },
                    },
                    {
                        "id": "f-2",
                        "attributes": {
                            "name": "Unsafe link",
                            "permalink": "javascript:alert(1)",
                        },
                    },
                ]
            },
        }[operation]
        return {
            "isError": False,
            "content": {"structuredContent": {"status": "success", "data": data}},
        }, False


def linked(client):
    return client.post(
        "/api/projects",
        json={"name": "Concept A", "zoho": {"portal_id": "100", "project_id": "200"}},
    )


def test_independent_creation_is_atomic_and_does_not_use_zoho(workspace):
    app, client = workspace
    setup(client)
    g = Gateway()
    app.state.chat_mcp = g
    p = client.post("/api/projects", json={"name": "  Independent  "})
    assert p.status_code == 200, p.text
    assert p.json()["name"] == "Independent" and p.json()["zoho_link"] is None
    assert g.calls == []
    assert client.post("/api/projects", json={"name": "  "}).status_code == 422
    assert len(client.get("/api/projects").json()) == 1
    assert client.post("/api/projects").status_code == 200


def test_linked_creation_discovers_real_ids_and_safe_metadata(workspace):
    app, client = workspace
    setup(client)
    g = Gateway()
    app.state.chat_mcp = g
    cap = client.get("/api/projects/sources/zoho/capabilities").json()
    assert cap["ready"]
    assert (
        client.get("/api/projects/sources/zoho/portals").json()["items"][0]["id"]
        == "100"
    )
    listing = client.get("/api/projects/sources/zoho/projects?portal_id=100").json()
    assert listing["has_more"] and listing["items"][0]["id"] == "200"
    response = linked(client)
    assert response.status_code == 200, response.text
    p = response.json()
    z = p["zoho_link"]
    assert z["project_id"] == "200" and z["portal_id"] == "100"
    assert z["crm_deals"][0]["id"] == "900"
    assert len(z["workdrive_folders"]) == 1
    assert client.get(f"/api/projects/{p['id']}").json()["zoho_link"] == z
    files = client.get(f"/api/projects/{p['id']}/zoho/files?folder_id=folder-A")
    assert files.status_code == 200, files.text
    assert files.json()["items"][0]["name"] == "Plan.pdf"
    assert files.json()["items"][1]["url"] is None
    before = len(g.calls)
    assert (
        client.get(
            f"/api/projects/{p['id']}/zoho/files?folder_id=unrelated"
        ).status_code
        == 404
    )
    assert len(g.calls) == before
    rev = p["revision"]
    refreshed = client.post(f"/api/projects/{p['id']}/zoho/refresh")
    assert refreshed.status_code == 200, refreshed.text
    assert client.get(f"/api/projects/{p['id']}").json()["revision"] == rev


def test_project_search_asks_zoho_when_the_tool_can_filter(workspace):
    app, client = workspace
    setup(client)
    g = Gateway()
    app.state.chat_mcp = g
    url = "/api/projects/sources/zoho/projects?portal_id=100&search="
    # Without a filter parameter the loaded page is narrowed instead.
    assert len(client.get(url + "CENTRE").json()["items"]) == 1
    assert client.get(url + "warehouse").json()["items"] == []
    assert not any("filter" in str(c[2]) for c in g.calls)
    g.filters = True
    assert len(client.get(url + "  rack   yard ").json()["items"]) == 1
    sent = g.calls[-1][2]["query_params"]["filter"]
    assert (
        '"value": ["rack yard"]' in sent and '"criteria_condition": "contains"' in sent
    )
    assert client.get(url).status_code == 200
    assert "filter" not in g.calls[-1][2]["query_params"]
    assert client.get(url + "x" * 101).status_code == 422


def test_unavailable_tools_are_reported_without_fake_projects_or_partial_creation(
    workspace,
):
    app, client = workspace
    setup(client)
    g = Gateway()
    app.state.chat_mcp = g
    g.missing = {"projects", "project", "files"}
    cap = client.get("/api/projects/sources/zoho/capabilities").json()
    assert not cap["ready"] and "Get projects" in cap["missing"]
    assert linked(client).status_code == 503
    assert client.get("/api/projects").json() == []
    g.missing = {"deals", "folders", "files"}
    response = linked(client)
    assert response.status_code == 200
    # Tools that Zoho MCP does not expose are skipped quietly: the CRM deal lookup replaces them.
    assert response.json()["zoho_link"]["issues"] == []


def test_unverified_id_and_injected_metadata_never_create_a_link(workspace):
    app, client = workspace
    setup(client)
    g = Gateway()
    app.state.chat_mcp = g
    g.wrong_id = True
    assert linked(client).status_code == 502
    assert client.get("/api/projects").json() == []
    assert (
        client.post(
            "/api/projects",
            json={
                "name": "Forged",
                "zoho": {
                    "portal_id": "100",
                    "project_id": "200",
                    "crm_deal_id": "fake",
                },
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/projects",
            json={"name": "Forged", "zoho": {"portal_id": "abc", "project_id": "200"}},
        ).status_code
        == 422
    )


def test_project_membership_and_chat_permission_control_external_reads(workspace):
    app, owner = workspace
    setup(owner)
    g = Gateway()
    app.state.chat_mcp = g
    p = linked(owner).json()
    pid = p["id"]
    member = owner.post("/api/users", json={**MEMBER, "tools": ["pallet"]}).json()
    with TestClient(app, headers={"X-Requested-With": "checkpoint"}) as editor:
        assert editor.post("/api/auth/login", json=MEMBER).status_code == 200
        assert editor.get(f"/api/projects/{pid}/zoho").status_code == 404
        assert editor.get("/api/projects/sources/zoho/portals").status_code == 403
        assert linked(editor).status_code == 403
        owner.post(f"/api/projects/{pid}/members", json={"email": MEMBER["email"]})
        assert editor.get(f"/api/projects/{pid}/zoho").status_code == 200
        assert (
            editor.get(f"/api/projects/{pid}/zoho/files?folder_id=folder-A").status_code
            == 403
        )
        changed = owner.patch(
            f"/api/users/{member['id']}",
            json={
                "name": MEMBER["name"],
                "role": "member",
                "tools": ["pallet", "chat"],
                "is_active": True,
            },
        )
        assert changed.status_code == 200, changed.text
        assert editor.post("/api/auth/login", json=MEMBER).status_code == 200
        assert (
            editor.get(f"/api/projects/{pid}/zoho/files?folder_id=folder-A").status_code
            == 200
        )
        owner.delete(f"/api/projects/{pid}/members/{member['id']}")
        before = len(g.calls)
        assert (
            editor.get(f"/api/projects/{pid}/zoho/files?folder_id=folder-A").status_code
            == 404
        )
        assert len(g.calls) == before
    with TestClient(app, headers={"X-Requested-With": "checkpoint"}) as stranger:
        assert (
            stranger.get("/api/projects/sources/zoho/capabilities").status_code == 401
        )


def test_refresh_keeps_last_verified_optional_references(workspace):
    app, client = workspace
    setup(client)
    g = Gateway()
    app.state.chat_mcp = g
    p = linked(client).json()
    pid = p["id"]
    g.fail = {"deals", "folders"}
    refreshed = client.post(f"/api/projects/{pid}/zoho/refresh")
    assert refreshed.status_code == 200, refreshed.text
    assert refreshed.json()["crm_deals"] == p["zoho_link"]["crm_deals"]
    assert len(refreshed.json()["issues"]) == 2
    g.wrong_id = True
    before = client.get(f"/api/projects/{pid}/zoho").json()
    assert client.post(f"/api/projects/{pid}/zoho/refresh").status_code == 502
    assert client.get(f"/api/projects/{pid}/zoho").json() == before


def test_read_only_guard_prevents_execution_even_if_metadata_changes():
    async def run():
        g = McpGateway()

        async def validate(*args):
            return {"annotations": {"readOnlyHint": False}}

        g.validate = validate
        with pytest.raises(ServiceError) as exc:
            await g.call("u", "zoho", "get_project", {}, read_only_required=True)
        assert exc.value.status_code == 403

    asyncio.run(run())


def test_text_envelopes_and_unsafe_urls_are_handled():
    assert unpack(
        {
            "content": {
                "content": [
                    {
                        "type": "text",
                        "text": '{"status":"success","data":{"projects":[]}}',
                    }
                ]
            }
        }
    ) == {"projects": []}
    assert safe_url("https://projects.zoho.com.evil.example/") is None
    assert safe_url("https://[bad") is None
    with pytest.raises(ServiceError):
        unpack({"truncated": True})


def test_project_assistant_receives_verified_refs_without_another_external_read(
    workspace,
):
    from backend.features.chat.workspace_tools import WorkspaceGateway

    app, client = workspace
    setup(client)
    g = Gateway()
    app.state.chat_mcp = g
    project = linked(client).json()
    user = client.get("/api/auth/me").json()
    before = len(g.calls)
    gateway = WorkspaceGateway(g, app.state.engine, user["id"], project["id"], "pallet")
    data, _ = asyncio.run(gateway.call(user["id"], "workspace", "get_active_tool", {}))
    assert data["zoho_link"]["project_id"] == "200"
    assert "fetched_at" not in data["zoho_link"]
    assert "url" not in data["zoho_link"]["workdrive_folders"][0]
    assert data["zoho_link"]["crm_deals"][0]["id"] == "900"
    assert data["zoho_link"]["workdrive_folders"][0]["id"] == "folder-A"
    assert len(g.calls) == before


def test_live_projects_tool_names_are_recognized_but_team_folder_files_are_not_misused():
    catalog = [
        {"name": name, "annotations": {"readOnlyHint": True}}
        for name in (
            "ZohoProjects_get_projects_list",
            "ZohoProjects_get_project_detail",
            "ZohoWorkdrive_Get_Team_Folder_Files",
        )
    ]
    reader = ZohoReader(Gateway(), "u", catalog)
    assert reader.tool("projects")["name"] == "ZohoProjects_get_projects_list"
    assert reader.tool("project")["name"] == "ZohoProjects_get_project_detail"
    assert reader.capabilities()["missing"] == ["Get portals"]
    # Project folders may be subfolders; a team-folder-only endpoint is not a generic folder listing.
    assert reader.tool("files") is None
    catalog.append(
        {
            "name": "ZohoWorkdrive_Get_Files_And_Folders",
            "annotations": {"readOnlyHint": True},
        }
    )
    assert reader.tool("files")["name"] == "ZohoWorkdrive_Get_Files_And_Folders"
    catalog[-1]["name"] = "ZohoWorkdrive_Get_File_List"
    assert reader.tool("files")["name"] == "ZohoWorkdrive_Get_File_List"


def test_listing_reads_use_small_pages_and_a_large_response_limit():
    """A real Zoho project row is ~7 KB; the 80 KB chat limit used to cut a page of 50."""
    gateway = Gateway()
    reader = asyncio.run(ZohoReader.load(gateway, 1))
    asyncio.run(reader.listing("projects", {"portal_id": "100"}))
    kwargs = gateway.calls[-1][3]
    arguments = gateway.calls[-1][2]["query_params"]
    assert kwargs["max_chars"] >= 300000
    assert arguments["per_page"] <= 25


def test_projects_listing_accepts_the_result_key_used_by_zoho_projects_v3():
    body = unpack(
        {
            "isError": False,
            "content": {
                "structuredContent": {
                    "status": "success",
                    "data": {"result": [{"id": "5", "name": "D-0583 - Rack"}]},
                }
            },
        }
    )
    assert [r["id"] for r in rows(body, ("projects",))] == ["5"]


def test_oauth_scope_errors_explain_how_to_fix_them():
    refused = {
        "isError": True,
        "content": {
            "structuredContent": {
                "status": "failure",
                "data": {
                    "error": {"status_code": "401", "title": "INVALID_OAUTHSCOPE"}
                },
            }
        },
    }
    with pytest.raises(ServiceError) as caught:
        unpack(refused)
    assert "reconnect Zoho" in caught.value.detail
    with pytest.raises(ServiceError) as other:
        unpack({"isError": True, "content": {"text": "boom"}})
    assert "reconnect" not in other.value.detail


def test_capabilities_never_answer_500_and_name_what_failed(workspace):
    app, client = workspace
    setup(client)

    class Broken(Gateway):
        async def tools(self, server, fresh=False):
            raise ValueError("secret-token-value")

    app.state.chat_mcp = Broken()
    body = client.get("/api/projects/sources/zoho/capabilities").json()
    assert body["ready"] is False and "ValueError" in body["error"]
    assert "secret-token-value" not in body["error"]

    class Unconfigured(Gateway):
        async def tools(self, server, fresh=False):
            raise ServiceError(404, "MCP connection not found.")

    app.state.chat_mcp = Unconfigured()
    body = client.get("/api/projects/sources/zoho/capabilities").json()
    assert body["configured"] is False and "not found" in body["error"]


def from_deal(client, deal_id=DEAL["id"], name="Fransyl racking"):
    return client.post(
        "/api/projects", json={"name": name, "zoho": {"deal_id": deal_id}}
    )


def test_a_project_is_made_from_a_crm_deal(workspace):
    app, client = workspace
    setup(client)
    g = Gateway()
    app.state.chat_mcp = g
    assert client.get("/api/projects/sources/zoho/capabilities").json()["deals"] is False
    g.crm = True
    assert (
        client.get("/api/projects/sources/zoho/capabilities?fresh=true").json()["deals"]
        is True
    )
    response = from_deal(client)
    assert response.status_code == 200, response.text
    link = response.json()["zoho_link"]
    assert link["deal_id"] == DEAL["id"] and link["project_id"] == "" and link["portal_id"] == ""
    assert link["name"] == "Racking installation Fransyl Ltee"
    assert link["deal"] == {
        "id": DEAL["id"],
        "name": "Racking installation Fransyl Ltee",
        "number": None,
        "pipeline": "Storage Solutions",
        "stage": "QUOTE",
        "account": "Fransyl Ltee",
        "owner": "Calvin Sacroug",
    }
    assert link["crm_deals"][0]["id"] == DEAL["id"] and link["workdrive_folders"] == []
    # Only the deal and the names of the projects (for its number) were read: no project is opened.
    assert {c[1] for c in g.calls} == {"deal_search", "portals", "projects"}
    refreshed = client.post(f"/api/projects/{response.json()['id']}/zoho/refresh")
    assert refreshed.status_code == 200, refreshed.text
    assert refreshed.json()["deal_id"] == DEAL["id"]


def test_the_deal_is_found_by_its_id_range_when_the_tool_has_no_ids_argument(workspace):
    app, client = workspace
    setup(client)
    g = Gateway()
    g.crm, g.deal_by_ids = True, False
    app.state.chat_mcp = g
    assert from_deal(client).status_code == 200
    assert any("filters" in c[2]["query_params"] for c in g.calls)


def test_an_unknown_deal_links_nothing(workspace):
    app, client = workspace
    setup(client)
    g = Gateway()
    g.crm = True
    app.state.chat_mcp = g
    refused = from_deal(client, deal_id="123")
    assert refused.status_code == 502 and "no such CRM deal" in refused.json()["detail"]
    assert client.get("/api/projects").json() == []


def test_a_selection_is_a_deal_or_a_zoho_projects_project_never_both(workspace):
    _, client = workspace
    setup(client)
    for zoho in (
        {"deal_id": "1", "portal_id": "2", "project_id": "3"},
        {"deal_id": "1", "portal_id": "2"},
        {"portal_id": "2"},
        {},
    ):
        bad = client.post("/api/projects", json={"name": "x", "zoho": zoho})
        assert bad.status_code == 422, zoho


def test_a_deal_made_into_a_project_takes_the_name_and_number_of_its_zoho_project(workspace):
    app, client = workspace
    setup(client)
    g = Gateway()
    g.crm = g.numbered = True
    app.state.chat_mcp = g
    link = from_deal(client).json()["zoho_link"]
    # Named like the Zoho Projects project, as is the WorkDrive folder Client Data looks for.
    assert link["name"] == NUMBERED_PROJECT["name"]
    assert link["deal"]["number"] == "D-0021"
    assert link["deal"]["name"] == "Racking installation Fransyl Ltee"


def test_deals_to_choose_from_show_their_number_and_are_found_by_it(workspace):
    app, client = workspace
    setup(client)
    g = Gateway()
    g.crm = g.numbered = g.list_all = True
    app.state.chat_mcp = g
    shown = client.get("/api/projects/sources/zoho/deals").json()
    deal = shown["items"][0]
    assert deal["deal_number"] == "D-0021" and deal["project_name"] == NUMBERED_PROJECT["name"]
    assert deal["name"] == "Racking installation Fransyl Ltee" and deal["account_name"] == "Fransyl Ltee"
    # The search looks in the names of the projects too: "D-0021" finds the deal by its project's id.
    client.get("/api/projects/sources/zoho/deals?search=d-0021")
    sent = g.calls[-1][2]["query_params"]["filters"]
    assert sent["group_operator"] == "OR"
    assert {"comparator": "in", "field": {"api_name": "Zoho_Projects_ID"}, "value": ["201"]} in sent["group"]
    assert sent["group"][0]["field"] == {"api_name": "Deal_Name"}
    # A word no project has: the deal names only.
    client.get("/api/projects/sources/zoho/deals?search=zzz")
    assert g.calls[-1][2]["query_params"]["filters"]["comparator"] == "contains"


def test_deals_without_a_zoho_project_are_listed_without_a_number(workspace):
    app, client = workspace
    setup(client)
    g = Gateway()
    g.crm = g.list_all = True
    app.state.chat_mcp = g
    deal = client.get("/api/projects/sources/zoho/deals").json()["items"][0]
    assert deal["deal_number"] == "" and deal["project_name"] == ""
    # The Zoho Projects tools being off does not break the list either.
    ZohoReader.numbers.update(items={}, at=0.0)
    g.missing = {"projects"}
    assert client.get("/api/projects/sources/zoho/deals").status_code == 200
