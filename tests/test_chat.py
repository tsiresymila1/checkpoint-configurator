import asyncio
import json
import time
from contextlib import asynccontextmanager
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from mcp.types import CallToolResult, TextContent
from sqlmodel import Session

from backend.app import create_app
from backend.core.config import Settings
from backend.core.errors import ServiceError
from backend.features.chat import provider
from backend.features.chat.mcp_client import McpGateway
from backend.features.chat.models import ChatProvider, ChatThread
from backend.features.chat.oauth import FileTokenStorage

HEADERS = {"X-Requested-With": "checkpoint"}
ADMIN = {
    "name": "Admin",
    "email": "admin@example.com",
    "password": "Test chat password 123!",
}


@pytest.fixture
def chat(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-key-not-real")
    monkeypatch.setenv("OPENAI_MODEL", "test-model")
    monkeypatch.setenv("CHAT_MCP_SERVERS", "[]")
    monkeypatch.delenv("ZOHO_MCP_URL", raising=False)
    monkeypatch.delenv("OPENAI_BASE_URL", raising=False)
    settings = Settings(
        tmp_path, f"sqlite:///{(tmp_path / 'studio.sqlite').as_posix()}"
    )
    app = create_app(settings)
    with TestClient(app, headers=HEADERS) as client:
        client.post("/api/auth/setup", json=ADMIN)
        yield app, client


def member(client, name="member", tools=None):
    return client.post(
        "/api/users",
        json={
            "name": name,
            "email": name + "@example.com",
            "password": "Test chat password 123!",
            "role": "member",
            "tools": tools or [],
        },
    ).json()


def login(client, name):
    client.post("/api/auth/logout")
    return client.post(
        "/api/auth/login",
        json={"email": name + "@example.com", "password": "Test chat password 123!"},
    )


def thread(client, model=None):
    response = client.post("/api/chat/threads", json={"model": model})
    assert response.status_code == 201, response.text
    return response.json()["id"]


def events(response):
    assert response.status_code == 200, response.text
    return [
        json.loads(line[6:])
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]


def usage():
    return {"input_tokens": 100, "output_tokens": 12, "cached_tokens": 40}


async def text_model(*args):
    for text in ["Hello ", "from the model."]:
        yield {"type": "delta", "text": text}
    yield {
        "type": "done",
        "items": [
            {
                "type": "message",
                "role": "assistant",
                "content": [{"type": "output_text", "text": "Hello from the model."}],
            }
        ],
        "usage": usage(),
    }


class FakeGateway:
    def __init__(self):
        self.executed = []

    async def validate(self, server, name, arguments):
        if arguments != {"id": "record-1"}:
            raise ServiceError(422, "Invalid test arguments")
        return {
            "name": name,
            "annotations": {"readOnlyHint": name == "read", "destructiveHint": False},
        }

    read_only = staticmethod(McpGateway.read_only)

    async def call(self, user, server, name, arguments, fresh=False):
        self.executed.append((user, name, arguments, fresh))
        return {"data": {"id": "record-1"}, "isError": False}, False


def tool_model(names):
    async def stream(config, context, *args):
        existing = [v for v in context if v.get("type") == "function_call"]
        if not existing:
            yield {
                "type": "done",
                "items": [
                    {
                        "type": "function_call",
                        "call_id": "call-" + name,
                        "name": "call_mcp_tool",
                        "arguments": json.dumps(
                            {
                                "server": "zoho",
                                "tool": name,
                                "arguments": {"id": "record-1"},
                            }
                        ),
                    }
                    for name in names
                ],
                "usage": usage(),
            }
        else:
            async for event in text_model():
                yield event

    return stream


def test_private_history_streaming_files_and_account_isolation(chat, monkeypatch):
    _app, client = chat
    monkeypatch.setattr(provider, "stream", text_model)
    member(client, tools=["chat"])
    tid = thread(client)
    file = client.post(
        "/api/chat/attachments", files={"file": ("../notes.txt", b"private notes")}
    ).json()
    assert file["name"] == "notes.txt" and file["readable"]
    data = events(
        client.post(
            f"/api/chat/threads/{tid}/messages",
            json={"text": "Review this", "attachments": [file["id"]]},
        )
    )
    assert [v["text"] for v in data if v["type"] == "delta"] == [
        "Hello ",
        "from the model.",
    ]
    assert data[-1]["usage"]["cached_tokens"] == 40
    detail = client.get(f"/api/chat/threads/{tid}").json()
    assert (
        len(detail["messages"]) == 2 and detail["messages"][-1]["status"] == "complete"
    )
    assert "context" not in detail["thread"] and "owner_id" not in detail["thread"]
    assert client.get("/api/chat/threads?q=Review").json()["items"][0]["id"] == tid
    assert client.get("/api/chat/threads?q=absent").json()["items"] == []
    login(client, "member")
    assert client.get("/api/chat/threads").json()["items"] == []
    for method, path in [
        ("get", f"/api/chat/threads/{tid}"),
        ("delete", f"/api/chat/threads/{tid}"),
        ("get", f"/api/chat/attachments/{file['id']}"),
    ]:
        assert getattr(client, method)(path).status_code == 404
    assert (
        client.post(
            f"/api/chat/threads/{thread(client)}/messages",
            json={"text": "Use foreign file", "attachments": [file["id"]]},
        ).status_code
        == 404
    )


def test_unconfigured_chat_has_no_invented_model(chat, monkeypatch):
    _, client = chat
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    config = client.get("/api/chat/config").json()
    assert config["models"] == [] and config["model_options"] == []
    assert config["default_model"] == "" and config["ai_ready"] is False
    assert client.post("/api/chat/threads", json={}).status_code == 503
    monkeypatch.setenv("OPENAI_API_KEY", "test-key-not-real")
    monkeypatch.delenv("OPENAI_MODEL", raising=False)
    monkeypatch.delenv("CHAT_DEFAULT_MODEL", raising=False)
    monkeypatch.delenv("CHAT_MODELS", raising=False)
    assert client.get("/api/chat/config").json()["models"] == []


def test_chat_and_provider_permissions_keys_encrypted_and_endpoint_change_guard(chat):
    app, client = chat
    account = member(client, tools=["chat"])
    other = member(client, "other")
    payload = {
        "name": "Private gateway",
        "kind": "openai_chat",
        "base_url": "http://127.0.0.1:7777/v1",
        "models": ["local-model"],
        "default_model": "local-model",
        "is_default": True,
        "api_key": "secret-provider-key",
        "allowed_users": [account["id"]],
    }
    response = client.post("/api/chat/providers", json=payload)
    assert response.status_code == 201, response.text
    value = response.json()
    assert (
        value["has_key"]
        and "secret" not in value
        and "secret-provider-key" not in response.text
    )
    with Session(app.state.engine) as session:
        stored = session.get(ChatProvider, value["id"])
        assert stored.secret and stored.secret != payload["api_key"]
    changed = {**payload, "base_url": "https://another.example/v1", "api_key": ""}
    assert (
        client.put(f"/api/chat/providers/{value['id']}", json=changed).status_code
        == 422
    )
    model = value["id"] + "::local-model"
    login(client, "member")
    config = client.get("/api/chat/config").json()
    assert model in config["models"] and config["default_model"] == model
    option = next(v for v in config["model_options"] if v["value"] == model)
    assert option["connection_id"] == value["id"]
    assert option["connection_name"] == "Private gateway"
    assert option["model_name"] == "local-model"
    assert option["connection_default"] is True
    assert "base_url" not in option and "secret" not in option
    assert client.get("/api/chat/providers").status_code == 403
    assert client.post("/api/chat/providers", json=payload).status_code == 403
    login(client, "other")
    assert client.get("/api/chat/config").status_code == 403
    login(client, "admin")
    assert (
        client.patch(
            f"/api/users/{other['id']}", json={**other, "tools": ["chat"]}
        ).status_code
        == 200
    )
    login(client, "other")
    assert model not in client.get("/api/chat/config").json()["models"]
    assert client.post("/api/chat/threads", json={"model": model}).status_code == 403


@pytest.mark.parametrize("approve", [True, False])
def test_writes_wait_for_exact_approval_and_cannot_be_executed_twice(
    chat, monkeypatch, approve
):
    app, client = chat
    gateway = FakeGateway()
    app.state.chat_mcp = gateway
    monkeypatch.setattr(provider, "stream", tool_model(["write"]))
    tid = thread(client)
    data = events(
        client.post(f"/api/chat/threads/{tid}/messages", json={"text": "Update record"})
    )
    call = next(v["call"] for v in data if v["type"] == "approval")
    assert call["arguments"] == {"id": "record-1"} and not gateway.executed
    assert (
        client.post(
            f"/api/chat/threads/{tid}/messages", json={"text": "Another request"}
        ).status_code
        == 409
    )
    done = events(
        client.post(
            f"/api/chat/threads/{tid}/approval",
            json={"call_id": call["id"], "approved": approve},
        )
    )
    assert done[-1]["type"] == "done"
    assert len(gateway.executed) == (1 if approve else 0)
    assert (
        client.post(
            f"/api/chat/threads/{tid}/approval",
            json={"call_id": call["id"], "approved": True},
        ).status_code
        == 409
    )
    detail = client.get(f"/api/chat/threads/{tid}").json()
    assert detail["calls"][0]["status"] == ("complete" if approve else "denied")
    answer = next(m for m in detail["messages"] if m["role"] == "assistant")
    assert answer["usage"]["input_tokens"] == 200
    assert answer["usage"]["cached_tokens"] == 80


def test_multiple_tool_calls_resume_pending_calls_before_returning_to_the_model(
    chat, monkeypatch
):
    app, client = chat
    gateway = FakeGateway()
    app.state.chat_mcp = gateway
    monkeypatch.setattr(provider, "stream", tool_model(["first_write", "second_write"]))
    tid = thread(client)
    data = events(
        client.post(f"/api/chat/threads/{tid}/messages", json={"text": "Two updates"})
    )
    for count in [1, 2]:
        call = next(v["call"] for v in data if v["type"] == "approval")
        data = events(
            client.post(
                f"/api/chat/threads/{tid}/approval",
                json={"call_id": call["id"], "approved": True},
            )
        )
        assert len(gateway.executed) == count
    assert data[-1]["type"] == "done"


def test_reads_run_without_confirmation_errors_are_saved_and_stop_recovers_stale_generation(
    chat, monkeypatch
):
    app, client = chat
    gateway = FakeGateway()
    app.state.chat_mcp = gateway
    monkeypatch.setattr(provider, "stream", tool_model(["read"]))
    tid = thread(client)
    data = events(
        client.post(f"/api/chat/threads/{tid}/messages", json={"text": "Read record"})
    )
    assert not any(v["type"] == "approval" for v in data) and len(gateway.executed) == 1

    async def broken(*args):
        yield {"type": "delta", "text": "partial"}
        raise RuntimeError("private credential must not appear")

    monkeypatch.setattr(provider, "stream", broken)
    data = events(
        client.post(f"/api/chat/threads/{tid}/messages", json={"text": "Error"})
    )
    assert "private credential" not in json.dumps(data)
    detail = client.get(f"/api/chat/threads/{tid}").json()
    assert (
        detail["messages"][-1]["content"] == "partial"
        and detail["messages"][-1]["events"]
    )
    with Session(app.state.engine) as session:
        value = session.get(ChatThread, tid)
        value.state = "running"
        value.run_id = "stale"
        session.add(value)
        session.commit()
    assert client.post(f"/api/chat/threads/{tid}/stop").status_code == 204
    assert client.get(f"/api/chat/threads/{tid}").json()["thread"]["state"] == "idle"


def test_delete_history_removes_only_unreferenced_files_and_anonymous_access_is_denied(
    chat, monkeypatch
):
    _app, client = chat
    monkeypatch.setattr(provider, "stream", text_model)
    fid = client.post(
        "/api/chat/attachments", files={"file": ("a.txt", b"notes")}
    ).json()["id"]
    tids = [thread(client), thread(client)]
    for tid in tids:
        events(
            client.post(
                f"/api/chat/threads/{tid}/messages",
                json={"text": "read", "attachments": [fid]},
            )
        )
    assert client.delete(f"/api/chat/threads/{tids[0]}").status_code == 204
    assert client.get(f"/api/chat/attachments/{fid}").status_code == 200
    assert client.delete(f"/api/chat/threads/{tids[1]}").status_code == 204
    assert client.get(f"/api/chat/attachments/{fid}").status_code == 404
    client.post("/api/auth/logout")
    assert client.get("/api/chat/config").status_code == 401


def test_mcp_cache_is_user_scoped_short_lived_and_invalidated_by_writes(monkeypatch):
    monkeypatch.setenv(
        "CHAT_MCP_SERVERS",
        json.dumps([{"id": "zoho", "label": "Zoho", "url": "https://mcp.example/mcp"}]),
    )
    catalog = [
        {
            "name": name,
            "inputSchema": {
                "type": "object",
                "properties": {"id": {"type": "string"}},
                "required": ["id"],
                "additionalProperties": False,
            },
            "annotations": {"readOnlyHint": name == "read", "destructiveHint": False},
        }
        for name in ["read", "write"]
    ]
    gateway = McpGateway()
    executed = []

    @asynccontextmanager
    async def fake_session(config):
        async def call(request, result_type):
            executed.append(request.root.params.name)
            return CallToolResult(content=[TextContent(type="text", text="ok")])

        yield SimpleNamespace(send_request=call)

    monkeypatch.setattr(gateway, "session", fake_session)

    async def tools(server, fresh=False):
        return catalog

    monkeypatch.setattr(gateway, "tools", tools)

    async def scenario():
        assert (await gateway.call("a", "zoho", "read", {"id": "1"}))[1] is False
        assert (await gateway.call("a", "zoho", "read", {"id": "1"}))[1] is True
        assert (await gateway.call("b", "zoho", "read", {"id": "1"}))[1] is False
        assert (await gateway.call("a", "zoho", "read", {"id": "1"}, fresh=True))[
            1
        ] is False
        await gateway.call("a", "zoho", "write", {"id": "1"})
        assert (await gateway.call("b", "zoho", "read", {"id": "1"}))[1] is False
        with pytest.raises(ServiceError):
            await gateway.call("a", "zoho", "write", {"unexpected": True})

    asyncio.run(scenario())
    assert executed == ["read", "read", "read", "write", "read"]


def test_oauth_expiry_understands_mcp_remote_milliseconds_and_sdk_seconds(tmp_path):
    path = tmp_path / "oauth.json"
    for multiplier in [1, 1000]:
        expiry = time.time() + 60
        path.write_text(
            json.dumps(
                {
                    "tokens": {
                        "access_token": "not-real",
                        "token_type": "Bearer",
                        "expires_at": expiry * multiplier,
                    }
                }
            )
        )
        storage = FileTokenStorage(path)
        assert abs(storage.expiry() - expiry) < 0.01
        assert 58 <= asyncio.run(storage.get_tokens()).expires_in <= 60


def test_bulk_user_delete_is_atomic_transfers_workspaces_and_removes_private_data(chat):
    from backend.features.chat.models import ChatAttachment, ChatCall, ChatMessage
    from backend.features.projects.models import Project, ProjectMember
    from backend.features.users.models import User

    app, client = chat
    admin = client.get("/api/auth/me").json()
    first, second = member(client, "first"), member(client, "second")
    with Session(app.state.engine) as session:
        workspace = Project(owner_id=first["id"], name="Preserved warehouse")
        session.add(workspace)
        session.commit()
        session.refresh(workspace)
        pid = workspace.id
        session.add(ProjectMember(project_id=pid, user_id=admin["id"]))
        conversation = ChatThread(owner_id=first["id"], model="test-model")
        session.add(conversation)
        session.commit()
        tid = conversation.id
        message = ChatMessage(thread_id=tid, role="assistant")
        session.add(message)
        session.commit()
        session.add(
            ChatCall(
                thread_id=tid,
                message_id=message.id,
                call_id="test",
                server="zoho",
                tool="test",
            )
        )
        session.add(
            ChatAttachment(
                id="private-file",
                owner_id=first["id"],
                name="private",
                mime="text/plain",
                size=1,
            )
        )
        session.commit()
    directory = app.state.settings.data_dir / "chat-files"
    directory.mkdir(exist_ok=True)
    (directory / "private-file").write_bytes(b"x")
    assert (
        client.post(
            "/api/users/bulk-delete", json={"ids": [first["id"], admin["id"]]}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/users/bulk-delete", json={"ids": [first["id"], "missing"]}
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/users/bulk-delete", json={"ids": [first["id"], second["id"]]}
        ).status_code
        == 204
    )
    with Session(app.state.engine) as session:
        assert session.get(User, first["id"]) is None
        assert session.get(User, second["id"]) is None
        assert session.get(Project, pid).owner_id == admin["id"]
        assert session.get(ProjectMember, (pid, admin["id"])) is None
        assert session.get(ChatThread, tid) is None
    assert not (directory / "private-file").exists()


def test_bulk_user_delete_requires_admin(chat):
    _app, client = chat
    member(client)
    login(client, "member")
    assert (
        client.post("/api/users/bulk-delete", json={"ids": ["someone"]}).status_code
        == 403
    )


def test_mcp_management_preserves_zoho_encrypts_tokens_and_applies_without_restart(
    chat, monkeypatch
):
    from backend.features.chat.mcp_client import servers
    from backend.features.chat.models import McpConnection

    app, client = chat
    monkeypatch.setenv("ZOHO_MCP_URL", "https://zoho.example/mcp")
    monkeypatch.setenv("ZOHO_MCP_OAUTH_FILE", "private-oauth.json")
    assert client.get("/api/chat/mcp-connections").json()[0]["id"] == "zoho"
    payload = {
        "label": "Analytics",
        "url": "https://analytics.example/mcp",
        "token": "private-mcp-token",
    }
    response = client.put("/api/chat/mcp-connections/analytics", json=payload)
    assert response.status_code == 200, response.text
    assert "private-mcp-token" not in client.get("/api/chat/mcp-connections").text
    with Session(app.state.engine) as session:
        assert session.get(McpConnection, "analytics").secret != "private-mcp-token"
    runtime = servers(app.state.engine, app.state.settings)
    assert runtime["zoho"]["oauth_file"] == "private-oauth.json"
    assert (
        runtime["analytics"]["headers"]["Authorization"] == "Bearer private-mcp-token"
    )
    assert (
        client.put(
            "/api/chat/mcp-connections/analytics",
            json={**payload, "url": "https://other.example/mcp", "token": ""},
        ).status_code
        == 422
    )
    assert (
        client.put(
            "/api/chat/mcp-connections/analytics",
            json={**payload, "token": "", "enabled": False},
        ).status_code
        == 200
    )
    assert "analytics" not in app.state.chat_mcp.servers()
    assert "zoho" in app.state.chat_mcp.servers()
    zoho = {"label": "Zoho CRM", "url": "https://zoho.example/mcp"}
    assert client.put("/api/chat/mcp-connections/zoho", json=zoho).status_code == 200
    assert app.state.chat_mcp.servers()["zoho"]["oauth_file"] == "private-oauth.json"
    assert (
        client.put(
            "/api/chat/mcp-connections/zoho", json={**zoho, "clear_token": True}
        ).status_code
        == 200
    )
    assert "oauth_file" not in app.state.chat_mcp.servers()["zoho"]
    member(client, tools=["chat"])
    login(client, "member")
    assert client.get("/api/chat/mcp-connections").status_code == 403
    assert (
        client.put("/api/chat/mcp-connections/analytics", json=payload).status_code
        == 403
    )
    public = client.get("/api/chat/config").text
    assert "private-mcp-token" not in public and "zoho.example" not in public


def test_mcp_edit_cannot_change_a_pending_action_target(chat):
    from backend.features.chat.models import ChatCall, ChatMessage

    app, client = chat
    tid = thread(client)
    with Session(app.state.engine) as session:
        message = ChatMessage(thread_id=tid, role="assistant")
        session.add(message)
        session.commit()
        session.add(
            ChatCall(
                thread_id=tid,
                message_id=message.id,
                call_id="pending",
                server="zoho",
                tool="write",
            )
        )
        session.commit()
    assert (
        client.put(
            "/api/chat/mcp-connections/zoho",
            json={"label": "Zoho", "url": "https://other.example/mcp"},
        ).status_code
        == 409
    )


def test_long_conversation_memory_is_reused_and_original_history_is_preserved(
    chat, monkeypatch
):
    from backend.features.chat.memory import model_context
    from backend.features.chat.models import ChatMessage

    app, client = chat
    monkeypatch.setenv("CHAT_CONTEXT_CHARS", "8000")
    tid = thread(client)
    context = []
    for i in range(7):
        context.extend(
            [
                {"role": "user", "content": f"Question {i} " + "x" * 1800},
                {"role": "assistant", "content": f"Answer {i}"},
            ]
        )
    with Session(app.state.engine) as session:
        stored = session.get(ChatThread, tid)
        stored.context = context
        stored.state = "running"
        stored.run_id = "memory-run"
        msg = ChatMessage(thread_id=tid, role="assistant", status="streaming")
        session.add(stored)
        session.add(msg)
        session.commit()
        mid = msg.id
        owner = stored.owner_id
    calls = []

    async def summary(config, items, previous, *args):
        calls.append((items, previous))
        return "User needs CRM record 123; write declined, not authorized.", usage()

    monkeypatch.setattr(provider, "summarize", summary)

    async def scenario():
        args = (
            app.state.engine,
            app.state.settings,
            owner,
            tid,
            "memory-run",
            mid,
            context,
            {},
            "model",
        )
        prompt, cost, compacted = await model_context(*args)
        assert compacted and cost["input_tokens"] == 100
        assert len(json.dumps(prompt)) < len(json.dumps(context))
        assert "record 123" in prompt[0]["content"]
        assert any("Question 6" in str(v) for v in prompt)
        again, cost, compacted = await model_context(*args)
        assert again == prompt and not compacted and not cost["input_tokens"]

    asyncio.run(scenario())
    assert len(calls) == 1
    with Session(app.state.engine) as session:
        stored = session.get(ChatThread, tid)
        assert (
            stored.context == context
            and stored.summarized_count == 8
            and stored.summary
        )
        assert session.get(ChatMessage, mid).events[0]["type"] == "memory"
    response = client.get(f"/api/chat/threads/{tid}").json()
    assert "summary" not in response["thread"]


def test_failed_memory_keeps_full_history(chat, monkeypatch):
    from backend.features.chat.memory import model_context
    from backend.features.chat.models import ChatMessage

    app, client = chat
    monkeypatch.setenv("CHAT_CONTEXT_CHARS", "8000")
    tid = thread(client)
    context = [{"role": "user", "content": "x" * 2200} for _ in range(6)]
    with Session(app.state.engine) as session:
        stored = session.get(ChatThread, tid)
        stored.context = context
        stored.run_id = "run"
        msg = ChatMessage(thread_id=tid, role="assistant")
        session.add(stored)
        session.add(msg)
        session.commit()
        mid = msg.id
        owner = stored.owner_id

    async def failed(*args):
        raise ServiceError(502, "Unavailable")

    monkeypatch.setattr(provider, "summarize", failed)
    with pytest.raises(ServiceError):
        asyncio.run(
            model_context(
                app.state.engine,
                app.state.settings,
                owner,
                tid,
                "run",
                mid,
                context,
                {},
                "model",
            )
        )
    with Session(app.state.engine) as session:
        stored = session.get(ChatThread, tid)
        assert (
            stored.context == context
            and stored.summary == ""
            and stored.summarized_count == 0
        )


def test_search_skips_unavailable_additional_mcp_servers(chat, monkeypatch):
    app, _client = chat
    monkeypatch.setenv(
        "CHAT_MCP_SERVERS",
        json.dumps(
            [
                {"id": "zoho", "url": "https://zoho.example/mcp"},
                {"id": "offline", "url": "https://offline.example/mcp"},
            ]
        ),
    )

    async def tools(server, fresh=False):
        if server == "offline":
            raise ServiceError(502, "Offline")
        return [
            {
                "name": "get_leads",
                "description": "Read leads",
                "inputSchema": {},
                "annotations": {"readOnlyHint": True},
            }
        ]

    monkeypatch.setattr(app.state.chat_mcp, "tools", tools)
    result = asyncio.run(app.state.chat_mcp.search("leads"))
    assert result[0]["server"] == "zoho"


def test_summary_context_never_splits_a_tool_exchange(chat, monkeypatch):
    from backend.features.chat.memory import cut_point

    app, _client = chat
    monkeypatch.setenv("CHAT_CONTEXT_CHARS", "8000")
    context = []
    for i in range(5):
        context.extend(
            [
                {"role": "user", "content": "x" * 2000},
                {"type": "function_call", "call_id": str(i)},
                {"type": "function_call_output", "call_id": str(i), "output": "ok"},
            ]
        )
    cut = cut_point(context, 0, app.state.engine)
    assert cut == 6 and context[cut]["role"] == "user"
    assert context[cut - 1]["type"] == "function_call_output"


def test_stream_compaction_reports_cost_and_reuses_the_saved_memory(chat, monkeypatch):
    app, client = chat
    monkeypatch.setenv("CHAT_CONTEXT_CHARS", "8000")
    tid = thread(client)
    context = [{"role": "user", "content": str(i) + "x" * 1800} for i in range(6)]
    with Session(app.state.engine) as session:
        stored = session.get(ChatThread, tid)
        stored.context = context
        session.add(stored)
        session.commit()
    summaries = []

    async def summarize(*args):
        summaries.append(args)
        return "Earlier CRM record 123 was discussed; no write approved.", usage()

    monkeypatch.setattr(provider, "summarize", summarize)
    monkeypatch.setattr(provider, "stream", text_model)
    first = events(
        client.post(f"/api/chat/threads/{tid}/messages", json={"text": "Continue"})
    )
    assert any(e["type"] == "memory" for e in first)
    assert first[-1]["usage"]["input_tokens"] == 200
    second = events(
        client.post(f"/api/chat/threads/{tid}/messages", json={"text": "What next?"})
    )
    assert second[-1]["usage"]["input_tokens"] == 100
    assert len(summaries) == 1
    with Session(app.state.engine) as session:
        stored = session.get(ChatThread, tid)
        assert stored.context[:6] == context


def test_oauth_preserves_the_refresh_token_when_refresh_response_omits_it(tmp_path):
    from mcp.shared.auth import OAuthToken

    storage = FileTokenStorage(tmp_path / "private.json")

    async def scenario():
        await storage.set_tokens(
            OAuthToken(
                access_token="first",
                refresh_token="renew",
                token_type="Bearer",
                expires_in=60,
            )
        )
        await storage.set_tokens(
            OAuthToken(access_token="second", token_type="Bearer", expires_in=60)
        )
        token = await storage.get_tokens()
        assert token.access_token == "second" and token.refresh_token == "renew"
        await storage.set_tokens(
            OAuthToken(
                access_token="third",
                refresh_token="rotated",
                token_type="Bearer",
                expires_in=60,
            )
        )
        assert (await storage.get_tokens()).refresh_token == "rotated"

    asyncio.run(scenario())
    assert not list(tmp_path.glob("*.tmp"))
