import base64
import hashlib
import json
import time
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient
from mcp.shared.auth import OAuthToken
from sqlmodel import Session
from test_chat import HEADERS, login, member
from test_chat import chat as chat  # noqa: PLC0414 -- Import the shared pytest fixture.

from backend.app import create_app
from backend.features.chat import oauth_flow
from backend.features.chat.models import McpConnection, McpOAuthFlow
from backend.features.chat.oauth import DatabaseTokenStorage


@pytest.fixture
def oauth(chat, monkeypatch):
    app, client = chat
    monkeypatch.setenv(
        "CHAT_MCP_SERVERS",
        json.dumps([{"id": "demo", "label": "Demo", "url": "https://mcp.example/mcp"}]),
    )
    seen = {"exchanges": [], "registrations": [], "challenge": None}

    def handle(request):
        path = request.url.path
        if request.url.host == "mcp.example" and path == "/mcp":
            if request.headers.get("authorization") == "Bearer access-private":
                message = json.loads(request.content)
                if message.get("method", "").startswith("notifications/"):
                    return httpx.Response(202)
                result = (
                    {
                        "protocolVersion": "2025-06-18",
                        "capabilities": {},
                        "serverInfo": {"name": "OAuth fixture", "version": "1"},
                    }
                    if message.get("method") == "initialize"
                    else {"tools": []}
                )
                return httpx.Response(
                    200, json={"jsonrpc": "2.0", "id": message["id"], "result": result}
                )
            return httpx.Response(
                401,
                headers={
                    "WWW-Authenticate": 'Bearer resource_metadata="https://mcp.example/.well-known/oauth-protected-resource"'
                },
            )
        if path == "/.well-known/oauth-protected-resource":
            return httpx.Response(
                200,
                json={
                    "resource": "https://mcp.example/mcp",
                    "authorization_servers": ["https://auth.example"],
                    "scopes_supported": ["crm.read"],
                },
            )
        if path == "/.well-known/oauth-authorization-server":
            return httpx.Response(
                200,
                json={
                    "issuer": "https://auth.example",
                    "authorization_endpoint": "https://auth.example/authorize",
                    "token_endpoint": "https://auth.example/token",
                    "registration_endpoint": "https://auth.example/register",
                    "response_types_supported": ["code"],
                    "grant_types_supported": ["authorization_code", "refresh_token"],
                    "code_challenge_methods_supported": ["S256"],
                    "token_endpoint_auth_methods_supported": [
                        "none",
                        "client_secret_post",
                        "client_secret_basic",
                    ],
                },
            )
        if path == "/register":
            body = json.loads(request.content)
            seen["registrations"].append(body)
            return httpx.Response(201, json={**body, "client_id": "sdk-client"})
        if path == "/token":
            body = parse_qs(request.content.decode())
            seen["exchanges"].append(body)
            if body.get("grant_type") == ["refresh_token"]:
                assert body["refresh_token"] == ["refresh-private"]
                assert body["resource"] == ["https://mcp.example/mcp"]
                return httpx.Response(
                    200,
                    json={
                        "access_token": "access-private",
                        "token_type": "Bearer",
                        "expires_in": 3600,
                    },
                )
            verifier = body["code_verifier"][0]
            challenge = (
                base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
                .rstrip(b"=")
                .decode()
            )
            assert challenge == seen["challenge"]
            assert body["code"] == ["good-code"]
            assert body["resource"] == ["https://mcp.example/mcp"]
            return httpx.Response(
                200,
                json={
                    "access_token": "access-private",
                    "refresh_token": "refresh-private",
                    "token_type": "Bearer",
                    "expires_in": 3600,
                },
            )
        return httpx.Response(404)

    original = httpx.AsyncClient
    monkeypatch.setattr(
        oauth_flow.httpx,
        "AsyncClient",
        lambda **kwargs: original(**kwargs, transport=httpx.MockTransport(handle)),
    )
    return app, client, seen


def begin(client, seen, body=None):
    response = client.post(
        "/api/chat/mcp-connections/demo/oauth",
        json=body or {},
        headers={"Origin": "http://localhost:8000"},
    )
    assert response.status_code == 200, response.text
    flow = wait(client, response.json()["id"], "authorizing")
    query = parse_qs(urlsplit(flow["authorization_url"]).query)
    seen["challenge"] = query["code_challenge"][0]
    assert query["code_challenge_method"] == ["S256"]
    assert query["resource"] == ["https://mcp.example/mcp"]
    assert query["redirect_uri"] == [
        "http://localhost:8000/api/chat/mcp-oauth/callback"
    ]
    if body and body.get("scope"):
        assert query["scope"] == [body["scope"]]
    return flow, query["state"][0]


def wait(client, flow_id, status):
    for _ in range(150):
        response = client.get(f"/api/chat/mcp-oauth/flows/{flow_id}")
        assert response.status_code == 200, response.text
        data = response.json()
        if data["status"] == status:
            return data
        assert data["status"] not in {"error", "cancelled"}, data
        time.sleep(0.02)
    raise AssertionError("OAuth flow did not advance")


def test_full_sdk_oauth_pkce_callback_and_encrypted_runtime_storage(oauth):
    app, client, seen = oauth
    flow, state = begin(client, seen)
    assert seen["registrations"]
    response = client.get(
        "/api/chat/mcp-oauth/callback",
        params={"state": state, "code": "good-code", "iss": "https://auth.example"},
    )
    assert response.status_code == 200, response.text
    assert "good-code" not in response.text
    wait(client, flow["id"], "connected")
    assert len(seen["exchanges"]) == 1
    assert (
        client.get(
            "/api/chat/mcp-oauth/callback", params={"state": state, "code": "good-code"}
        ).status_code
        == 409
    )
    with Session(app.state.engine) as session:
        stored = session.get(McpConnection, "demo")
        assert "access-private" not in stored.oauth_data and not stored.inherit_auth
        assert not session.get(McpOAuthFlow, flow["id"]).secret
    assert app.state.chat_mcp.servers()["demo"]["oauth_connection"] == "demo"
    storage = DatabaseTokenStorage(
        app.state.engine, app.state.settings, "demo", "https://mcp.example/mcp"
    )
    stale = DatabaseTokenStorage(
        app.state.engine, app.state.settings, "demo", "https://mcp.example/mcp"
    )
    stale.read()
    import asyncio

    async def check():
        assert (await storage.get_tokens()).refresh_token == "refresh-private"
        await storage.set_tokens(
            OAuthToken(
                access_token="refreshed-private", token_type="Bearer", expires_in=60
            )
        )
        assert (await storage.get_tokens()).refresh_token == "refresh-private"

    asyncio.run(check())
    from backend.core.errors import ServiceError

    with pytest.raises(ServiceError):
        stale.write("tokens", {"access_token": "stale"})
    assert (
        client.put(
            "/api/chat/mcp-connections/demo",
            json={"label": "Demo", "url": "https://different.example/mcp"},
        ).status_code
        == 422
    )
    listing = client.get("/api/chat/mcp-connections")
    assert (
        "access-private" not in listing.text and "refresh-private" not in listing.text
    )
    assert next(c for c in listing.json() if c["id"] == "demo")["oauth_connected"]
    tokens = storage.read()["tokens"]
    storage.write("tokens", {**tokens, "expires_at": time.time() - 10})
    assert asyncio.run(app.state.chat_mcp.tools("demo", fresh=True)) == []
    assert seen["exchanges"][-1]["grant_type"] == ["refresh_token"]


def test_callback_can_arrive_at_another_worker(oauth):
    app, client, seen = oauth
    flow, state = begin(client, seen)
    with TestClient(create_app(app.state.settings), headers=HEADERS) as other:
        other.cookies.update(client.cookies)
        response = other.get(
            "/api/chat/mcp-oauth/callback", params={"state": state, "code": "good-code"}
        )
        assert response.status_code == 200, response.text
        wait(other, flow["id"], "connected")
    assert len(seen["exchanges"]) == 1


def test_oauth_state_issuer_and_administrator_session_are_bound(oauth):
    _app, client, seen = oauth
    flow, state = begin(client, seen)
    assert (
        client.get(
            "/api/chat/mcp-oauth/callback",
            params={"state": "wrong-state", "code": "good-code"},
        ).status_code
        == 400
    )
    assert (
        client.get(
            "/api/chat/mcp-oauth/callback",
            params={
                "state": state,
                "code": "good-code",
                "iss": "https://wrong.example",
            },
        ).status_code
        == 400
    )
    assert not seen["exchanges"]
    assert (
        client.put(
            "/api/chat/mcp-connections/demo",
            json={"label": "Changed", "url": "https://other.example/mcp"},
        ).status_code
        == 409
    )
    member(client, "another")
    login(client, "another")
    assert client.get(f"/api/chat/mcp-oauth/flows/{flow['id']}").status_code == 403
    assert (
        client.get(
            "/api/chat/mcp-oauth/callback", params={"state": state, "code": "good-code"}
        ).status_code
        == 403
    )
    assert (
        client.post("/api/chat/mcp-connections/demo/oauth", json={}).status_code == 403
    )


@pytest.mark.parametrize("outcome", ["denied", "cancelled", "expired"])
def test_denial_cancel_and_expiry_clear_transient_codes(oauth, outcome):
    app, client, seen = oauth
    flow, state = begin(client, seen)
    if outcome == "denied":
        assert (
            client.get(
                "/api/chat/mcp-oauth/callback",
                params={"state": state, "error": "access_denied"},
            ).status_code
            == 200
        )
    elif outcome == "cancelled":
        assert (
            client.post(
                f"/api/chat/mcp-oauth/flows/{flow['id']}/cancel", json={}
            ).status_code
            == 204
        )
    else:
        with Session(app.state.engine) as session:
            stored = session.get(McpOAuthFlow, flow["id"])
            stored.expires_at = time.time() - 1
            session.add(stored)
            session.commit()
    result = client.get(f"/api/chat/mcp-oauth/flows/{flow['id']}").json()
    assert result["status"] in {"error", "cancelled"}
    assert not result["authorization_url"]
    with Session(app.state.engine) as session:
        assert not session.get(McpOAuthFlow, flow["id"]).secret
        assert session.get(McpConnection, "demo") is None
    assert not seen["exchanges"]


def test_registered_client_is_supported_without_dynamic_registration(oauth):
    _app, client, seen = oauth
    flow, state = begin(
        client,
        seen,
        {
            "client_id": "registered-client",
            "client_secret": "private-client-secret",
            "scope": "custom.read",
        },
    )
    assert not seen["registrations"]
    assert (
        "private-client-secret"
        not in client.get(f"/api/chat/mcp-oauth/flows/{flow['id']}").text
    )
    assert (
        client.get(
            "/api/chat/mcp-oauth/callback", params={"state": state, "code": "good-code"}
        ).status_code
        == 200
    )
    wait(client, flow["id"], "connected")
    assert seen["exchanges"][0]["client_id"] == ["registered-client"]


def test_callback_origin_is_not_taken_from_an_untrusted_host(oauth):
    _app, client, _seen = oauth
    assert (
        client.post(
            "/api/chat/mcp-connections/demo/oauth",
            json={},
            headers={"Origin": "https://evil.example"},
        ).status_code
        == 403
    )
    assert (
        client.post("/api/chat/mcp-connections/demo/oauth", json={}).status_code == 422
    )


def test_same_administrator_in_a_new_login_cannot_consume_old_oauth_state(oauth):
    _app, client, seen = oauth
    flow, state = begin(client, seen)
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "Test chat password 123!"},
    )
    assert response.status_code == 200
    assert client.get(f"/api/chat/mcp-oauth/flows/{flow['id']}").status_code == 404
    assert (
        client.get(
            "/api/chat/mcp-oauth/callback", params={"state": state, "code": "good-code"}
        ).status_code
        == 400
    )
    assert not seen["exchanges"]
