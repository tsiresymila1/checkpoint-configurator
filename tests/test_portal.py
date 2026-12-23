import io

import pytest
from test_auth import MEMBER, setup
from test_auth import workspace as workspace  # noqa: PLC0414

from backend.features.portal import router as portal


def glb():
    return {"file": ("warehouse.glb", io.BytesIO(b"glTF" + b"0" * 64), "model/gltf-binary")}


@pytest.fixture
def linked(monkeypatch):
    monkeypatch.setenv("PORTAL_URL", "https://portal.example")
    monkeypatch.setenv("PORTAL_API_TOKEN", "t" * 32)
    sent = []

    async def deliver(url, token, deal, name, publish, upload):
        sent.append((url, token, deal, name, publish, upload.filename, upload.file.read()))
        return {"ok": True, "project": deal, "status": "pending", "replaced": False}

    monkeypatch.setattr(portal, "deliver", deliver)
    return sent


def test_status_tells_whether_the_portal_is_linked(workspace, monkeypatch):
    app, client = workspace
    setup(client)
    monkeypatch.delenv("PORTAL_URL", raising=False)
    assert client.get("/api/portal/status").json() == {"configured": False}
    monkeypatch.setenv("PORTAL_URL", "https://portal.example")
    monkeypatch.setenv("PORTAL_API_TOKEN", "t" * 32)
    assert client.get("/api/portal/status").json() == {"configured": True}


def test_without_setup_the_route_says_so(workspace, monkeypatch):
    app, client = workspace
    setup(client)
    monkeypatch.delenv("PORTAL_URL", raising=False)
    response = client.post("/api/portal/models", data={"deal": "D-0570"}, files=glb())
    assert response.status_code == 503


def test_a_model_is_forwarded_with_the_server_token(workspace, linked):
    app, client = workspace
    setup(client)
    response = client.post("/api/portal/models", data={"deal": "D-0570", "name": "Layout", "publish": "true"}, files=glb())
    assert response.status_code == 200
    assert response.json() == {"ok": True, "deal": "D-0570", "status": "pending", "replaced": False}
    url, token, deal, name, publish, filename, content = linked[0]
    assert (url, token, deal, name, publish, filename) == ("https://portal.example", "t" * 32, "D-0570", "Layout", True, "warehouse.glb")
    assert content.startswith(b"glTF")
    assert "t" * 32 not in response.text


def test_bad_deal_and_bad_file_are_refused_before_sending(workspace, linked):
    app, client = workspace
    setup(client)
    assert client.post("/api/portal/models", data={"deal": "../etc"}, files=glb()).status_code == 422
    other = {"file": ("notes.exe", io.BytesIO(b"x"), "application/octet-stream")}
    assert client.post("/api/portal/models", data={"deal": "D-0570"}, files=other).status_code == 422
    empty = {"file": ("empty.glb", io.BytesIO(b""), "model/gltf-binary")}
    assert client.post("/api/portal/models", data={"deal": "D-0570"}, files=empty).status_code == 422
    assert linked == []


def test_a_user_without_the_configurator_cannot_send(workspace, linked):
    app, client = workspace
    setup(client)
    client.post("/api/users", json={**MEMBER, "tools": []})
    client.post("/api/auth/logout")
    client.post("/api/auth/login", json={"email": MEMBER["email"], "password": MEMBER["password"]})
    assert client.post("/api/portal/models", data={"deal": "D-0570"}, files=glb()).status_code == 403
    assert linked == []
