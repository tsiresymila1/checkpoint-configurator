import asyncio
import json

import pytest
from test_chat import (
    FakeGateway,
    events,
    login,
    member,
    text_model,
    usage,
)
from test_chat import chat as chat  # noqa: PLC0414 -- Shared authenticated fixture.

from backend.core.errors import ServiceError
from backend.features.chat import provider
from backend.features.chat.workspace_tools import WorkspaceGateway


def workspace(client):
    project = client.post("/api/projects", json={}).json()
    response = client.put(
        f"/api/projects/{project['id']}/tools/configurator",
        json={"revision": project["revision"], "settings": {"length": 80, "width": 50}},
    )
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.parametrize(
    "approve,conflict", [(True, False), (False, False), (True, True)]
)
def test_workspace_changes_share_the_durable_approval_boundary(
    chat, monkeypatch, approve, conflict
):
    _app, client = chat
    project = workspace(client)
    scope = {"workspace_id": project["id"], "workspace_tool": "configurator"}
    tid = client.post("/api/chat/threads", json=scope).json()["id"]
    assert client.get("/api/chat/threads").json()["items"] == []

    async def edit_tool(config, context, *args):
        assert "configurator" in config["workspace_context"]
        if any(v.get("type") == "function_call_output" for v in context):
            async for part in text_model():
                yield part
        else:
            yield {
                "type": "done",
                "usage": usage(),
                "items": [
                    {
                        "type": "function_call",
                        "call_id": "change-tool",
                        "name": "call_mcp_tool",
                        "arguments": json.dumps(
                            {
                                "server": "workspace",
                                "tool": "update_active_tool",
                                "arguments": {
                                    "revision": project["revision"],
                                    "patch": {"length": 100},
                                },
                            }
                        ),
                    }
                ],
            }

    monkeypatch.setattr(provider, "stream", edit_tool)
    parts = events(
        client.post(
            f"/api/chat/threads/{tid}/messages",
            json={"text": "Change length to 100 feet"},
        )
    )
    call = next(v["call"] for v in parts if v["type"] == "approval")
    assert (
        client.get(f"/api/projects/{project['id']}").json()["tool_settings"][
            "configurator"
        ]["length"]
        == 80
    )
    if conflict:
        changed = client.put(
            f"/api/projects/{project['id']}/tools/configurator",
            json={
                "revision": project["revision"],
                "settings": {"length": 80, "width": 60},
            },
        )
        assert changed.status_code == 200
    result = events(
        client.post(
            f"/api/chat/threads/{tid}/approval",
            json={"call_id": call["id"], "approved": approve},
        )
    )
    assert any(v["type"] == "done" for v in result)
    updated = client.get(f"/api/projects/{project['id']}").json()
    assert updated["tool_settings"]["configurator"] == {
        "length": 100 if approve and not conflict else 80,
        "width": 60 if conflict else 50,
    }
    assert updated["revision"] == project["revision"] + int(approve or conflict)
    if conflict:
        assert any(
            v["type"] == "tool" and v["call"]["status"] == "error" for v in result
        )
    assert (
        client.post(
            f"/api/chat/threads/{tid}/approval",
            json={"call_id": call["id"], "approved": True},
        ).status_code
        == 409
    )
    assert [
        t["id"] for t in client.get("/api/chat/threads", params=scope).json()["items"]
    ] == [tid]


def test_workspace_gateway_checks_revision_schema_permissions_and_keeps_zoho(chat):
    app, client = chat
    project = workspace(client)
    owner = client.get("/api/auth/me").json()["id"]
    gateway = WorkspaceGateway(
        FakeGateway(), app.state.engine, owner, project["id"], "configurator"
    )
    read, cached = asyncio.run(gateway.call(owner, "workspace", "get_active_tool", {}))
    assert read["settings"] == {"length": 80, "width": 50} and not cached
    asyncio.run(
        gateway.call(
            owner,
            "workspace",
            "update_active_tool",
            {"revision": read["revision"], "patch": {"length": 90}},
        )
    )
    with pytest.raises(ServiceError) as error:
        asyncio.run(
            gateway.call(
                owner,
                "workspace",
                "update_active_tool",
                {"revision": read["revision"], "patch": {"width": 60}},
            )
        )
    assert error.value.status_code == 409
    with pytest.raises(ServiceError):
        asyncio.run(
            gateway.call(
                owner,
                "workspace",
                "update_active_tool",
                {"revision": read["revision"] + 1, "patch": {"length": -1}},
            )
        )
    with pytest.raises(ServiceError):
        asyncio.run(
            gateway.validate("workspace", "get_active_tool", {"workspace_id": "other"})
        )
    result, _ = asyncio.run(gateway.call(owner, "zoho", "read", {"id": "record-1"}))
    assert result["data"]["id"] == "record-1"
    account = member(client, tools=["chat", "configurator"])
    client.post(
        f"/api/projects/{project['id']}/members", json={"email": account["email"]}
    )
    login(client, "member")
    scope = {"workspace_id": project["id"], "workspace_tool": "configurator"}
    tid = client.post("/api/chat/threads", json=scope).json()["id"]
    login(client, "admin")
    client.delete(f"/api/projects/{project['id']}/members/{account['id']}")
    login(client, "member")
    assert client.get(f"/api/chat/threads/{tid}").status_code == 404
    assert client.post("/api/chat/threads", json=scope).status_code == 404
    assert (
        client.post(
            "/api/chat/threads", json={"workspace_id": project["id"]}
        ).status_code
        == 422
    )


def test_workspace_scope_requires_tool_permission(chat):
    _, client = chat
    project = workspace(client)
    account = member(client, tools=["chat"])
    client.post(
        f"/api/projects/{project['id']}/members", json={"email": account["email"]}
    )
    login(client, "member")
    assert (
        client.post(
            "/api/chat/threads",
            json={"workspace_id": project["id"], "workspace_tool": "configurator"},
        ).status_code
        == 403
    )


def test_analysis_assistant_needs_its_own_permission_and_cannot_edit(chat):
    app, client = chat
    project = workspace(client)
    scope = {"workspace_id": project["id"], "workspace_tool": "analysis"}
    cases = ((["chat"], 403), (["analysis"], 403), (["chat", "analysis"], 201))
    for index, (tools, expected) in enumerate(cases):
        name = f"analyst{index}"
        account = member(client, name=name, tools=tools)
        client.post(
            f"/api/projects/{project['id']}/members", json={"email": account["email"]}
        )
        login(client, name)
        assert client.post("/api/chat/threads", json=scope).status_code == expected
        login(client, "admin")
    owner = client.get("/api/auth/me").json()["id"]
    gateway = WorkspaceGateway(
        FakeGateway(), app.state.engine, owner, project["id"], "analysis"
    )
    found = asyncio.run(gateway.search("project", "workspace"))
    assert [t["name"] for t in found] == ["interact_active_tool", "get_active_tool"]
    with pytest.raises(ServiceError):
        asyncio.run(
            gateway.validate(
                "workspace", "update_active_tool", {"revision": 0, "patch": {"a": 1}}
            )
        )
