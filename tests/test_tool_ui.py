import json
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from sqlmodel import Session, select
from test_chat import FakeGateway, events, text_model, usage
from test_chat import chat as chat  # noqa: PLC0414 -- Shared authenticated app fixture.
from test_workspace_chat import workspace

from backend.features.chat import provider, ui_actions
from backend.features.chat.models import ChatCall, ChatMessage, ChatThread


def start(chat, monkeypatch):
    app, client = chat
    project = workspace(client)
    tid = client.post(
        "/api/chat/threads",
        json={"workspace_id": project["id"], "workspace_tool": "configurator"},
    ).json()["id"]
    app.state.chat_mcp = FakeGateway()

    async def model(config, context, *args):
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
                        "call_id": "ui-plan",
                        "name": "call_mcp_tool",
                        "arguments": json.dumps(
                            {
                                "server": "workspace",
                                "tool": "interact_active_tool",
                                "arguments": {"action": "set_view", "value": "plan"},
                            }
                        ),
                    }
                ],
            }

    monkeypatch.setattr(provider, "stream", model)
    return app, client, project, tid


@pytest.mark.parametrize("ok", [True, False])
def test_ui_actions_wait_for_exact_acknowledgement_without_data_writes(
    chat, monkeypatch, ok
):
    app, client, project, tid = start(chat, monkeypatch)
    with ThreadPoolExecutor() as pool:
        task = pool.submit(
            client.post,
            f"/api/chat/threads/{tid}/messages",
            json={"text": "Show the plan"},
        )
        call = None
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            with Session(app.state.engine) as session:
                call = session.exec(
                    select(ChatCall).where(ChatCall.thread_id == tid)
                ).first()
                if call:
                    break
            time.sleep(0.02)
        assert call and call.status == "running" and not task.done()
        path = f"/api/chat/threads/{tid}/ui-actions/{call.id}"
        assert (
            client.post(
                path.replace(tid, "wrong-thread"), json={"ok": True}
            ).status_code
            == 404
        )
        result = client.post(
            path,
            json={
                "ok": ok,
                "message": "Applied" if ok else "Not available",
                "data": {"view": "plan"} if ok else {},
            },
        )
        assert result.status_code == 200, result.text
        parts = events(task.result(timeout=5))
    command = next(v for v in parts if v["type"] == "ui_action")
    assert (
        command["workspace_id"] == project["id"]
        and command["workspace_tool"] == "configurator"
    )
    assert command["arguments"] == {"action": "set_view", "value": "plan"}
    assert not any(v["type"] == "approval" for v in parts)
    completed = [v["call"] for v in parts if v["type"] == "tool"][-1]
    assert completed["status"] == ("complete" if ok else "error")
    assert json.loads(completed["result"])["isError"] is not ok
    assert client.post(path, json={"ok": True}).status_code == 409
    assert (
        client.get(f"/api/projects/{project['id']}").json()["revision"]
        == project["revision"]
    )


def test_missing_interface_never_reports_a_successful_action(chat, monkeypatch):
    _, client, _, tid = start(chat, monkeypatch)
    monkeypatch.setattr(ui_actions, "UI_TIMEOUT_SECONDS", 0.05)
    parts = events(
        client.post(f"/api/chat/threads/{tid}/messages", json={"text": "Show plan"})
    )
    calls = [v["call"] for v in parts if v["type"] == "tool"]
    assert calls[-1]["status"] == "error"
    assert "unconfirmed" in calls[-1]["result"]


def test_ui_ack_rejects_oversized_or_invalid_results(chat):
    _, client = chat
    path = "/api/chat/threads/no-thread/ui-actions/no-call"
    assert (
        client.post(path, json={"ok": True, "data": {"text": "x" * 21000}}).status_code
        == 422
    )
    assert (
        client.post(path, json={"ok": True, "unexpected": "field"}).status_code == 422
    )


def test_ui_ack_cannot_approve_a_saved_data_change(chat):
    app, client = chat
    project = workspace(client)
    tid = client.post(
        "/api/chat/threads",
        json={"workspace_id": project["id"], "workspace_tool": "configurator"},
    ).json()["id"]
    with Session(app.state.engine) as session:
        thread = session.get(ChatThread, tid)
        thread.state = "running"
        message = ChatMessage(thread_id=tid, role="assistant")
        session.add(message)
        session.flush()
        call = ChatCall(
            thread_id=tid,
            message_id=message.id,
            call_id="write",
            server="workspace",
            tool="update_active_tool",
            arguments={"patch": {"length": 100}},
            status="pending",
        )
        session.add(thread)
        session.add(call)
        session.commit()
        cid = call.id
    assert (
        client.post(
            f"/api/chat/threads/{tid}/ui-actions/{cid}", json={"ok": True}
        ).status_code
        == 409
    )
    with Session(app.state.engine) as session:
        assert session.get(ChatCall, cid).status == "pending"
    assert (
        client.get(f"/api/projects/{project['id']}").json()["revision"]
        == project["revision"]
    )
