from pathlib import Path
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from backend.app import create_app
from backend.core.config import Settings
from backend.features.auth.models import AuthSession
from backend.features.users.models import User

HEADERS = {"X-Requested-With": "checkpoint"}
ADMIN = {
    "name": "Administrator",
    "email": "admin@example.com",
    "password": "Test password 123!",
}
MEMBER = {
    "name": "Member",
    "email": "member@example.com",
    "password": "Member password 123!",
    "role": "member",
}


@pytest.fixture
def workspace(tmp_path):
    app = create_app(
        Settings(tmp_path, f"sqlite:///{(tmp_path / 'studio.sqlite').as_posix()}")
    )
    with TestClient(app, headers=HEADERS) as client:
        yield app, client


def setup(client):
    result = client.post("/api/auth/setup", json=ADMIN)
    assert result.status_code == 200
    return result.json()


def test_setup_is_once_cookie_is_httponly_and_password_is_hashed(workspace):
    app, client = workspace
    assert client.get("/api/auth/status").json() == {
        "setup_required": True,
        "setup_enabled": True,
        "mail_enabled": False,
    }
    result = client.post("/api/auth/setup", json=ADMIN)
    assert result.status_code == 200
    assert "httponly" in result.headers["set-cookie"].lower()
    assert "samesite=lax" in result.headers["set-cookie"].lower()
    assert "password" not in str(result.json())
    assert client.post("/api/auth/setup", json=ADMIN).status_code == 409
    assert client.get("/api/auth/me").json()["role"] == "admin"
    with Session(app.state.engine) as session:
        user = session.exec(select(User)).one()
        assert (
            user.password_hash.startswith("$argon2")
            and user.password_hash != ADMIN["password"]
        )
        token = client.cookies.get("checkpoint_session")
        assert session.exec(select(AuthSession)).one().digest != token


def test_anonymous_requests_and_cross_origin_mutations_are_blocked(workspace):
    _, client = workspace
    assert client.get("/api/projects").status_code == 401
    assert client.get("/api/users").status_code == 401
    assert client.post("/api/projects").status_code == 401
    assert (
        client.post(
            "/api/auth/setup", json=ADMIN, headers={"Origin": "https://foreign.example"}
        ).status_code
        == 403
    )
    with TestClient(client.app) as no_header:
        assert no_header.post("/api/auth/setup", json=ADMIN).status_code == 403
    assert client.get("/api/auth/status").json()["setup_required"]


def test_members_cannot_read_or_modify_other_projects_or_manage_accounts(workspace):
    _, client = workspace
    setup(client)
    pid = client.post("/api/projects").json()["id"]
    doc = client.post(
        f"/api/projects/{pid}/documents", files={"file": ("brief.txt", b"private")}
    ).json()["documents"][0]
    assert client.post("/api/users", json=MEMBER).status_code == 200
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json=MEMBER).status_code == 200
    assert client.get("/api/projects").json() == []
    assert client.get(f"/api/projects/{pid}").status_code == 404
    assert (
        client.put(
            f"/api/projects/{pid}",
            json={"name": "Take over", "brief": "", "requirements": []},
        ).status_code
        == 404
    )
    assert (
        client.delete(f"/api/projects/{pid}/documents/{doc['id']}").status_code == 404
    )
    assert (
        client.post(
            f"/api/projects/{pid}/documents", files={"file": ("new.txt", b"text")}
        ).status_code
        == 404
    )
    assert client.get("/api/users").status_code == 403
    assert (
        client.post(
            "/api/users", json={**MEMBER, "email": "other@example.com", "role": "admin"}
        ).status_code
        == 403
    )
    mine = client.post("/api/projects").json()
    assert client.get("/api/projects").json()[0]["id"] == mine["id"]


def test_logout_and_expired_sessions_cannot_be_reused(workspace):
    app, client = workspace
    setup(client)
    token = client.cookies.get("checkpoint_session")
    assert client.post("/api/auth/logout").status_code == 200
    client.cookies.set("checkpoint_session", token)
    assert client.get("/api/auth/me").status_code == 401
    client.cookies.clear()
    client.post("/api/auth/login", json=ADMIN)
    with Session(app.state.engine) as session:
        row = session.exec(select(AuthSession)).one()
        row.expires_at = time.time() - 1
        session.add(row)
        session.commit()
    assert client.get("/api/auth/me").status_code == 401


def test_admin_deactivation_revokes_member_session_and_self_lockout_is_rejected(
    workspace,
):
    _, admin = workspace
    me = setup(admin)
    member = admin.post("/api/users", json=MEMBER).json()
    with TestClient(admin.app, headers=HEADERS) as other:
        other.post("/api/auth/login", json=MEMBER)
        assert other.get("/api/auth/me").status_code == 200
        assert (
            admin.patch(
                "/api/users/" + member["id"],
                json={"name": "Member", "role": "member", "is_active": False},
            ).status_code
            == 200
        )
        assert other.get("/api/auth/me").status_code == 401
    assert (
        admin.patch(
            "/api/users/" + me["id"],
            json={"name": me["name"], "role": "member", "is_active": True},
        ).status_code
        == 422
    )


def test_password_change_invalidates_other_sessions(workspace):
    _, client = workspace
    setup(client)
    with TestClient(client.app, headers=HEADERS) as other:
        other.post("/api/auth/login", json=ADMIN)
        assert (
            client.post(
                "/api/auth/password",
                json={"current_password": "wrong", "new_password": "New password 456!"},
            ).status_code
            == 400
        )
        assert (
            client.post(
                "/api/auth/password",
                json={
                    "current_password": ADMIN["password"],
                    "new_password": "New password 456!",
                },
            ).status_code
            == 200
        )
        assert client.get("/api/auth/me").status_code == 200
        assert other.get("/api/auth/me").status_code == 401


def test_login_attempts_are_limited_and_errors_do_not_disclose_account_existence(
    workspace,
):
    _, client = workspace
    setup(client)
    for _ in range(10):
        response = client.post(
            "/api/auth/login",
            json={"email": "unknown@example.com", "password": "wrong"},
        )
        assert (
            response.status_code == 401
            and response.json()["detail"] == "Invalid email or password."
        )
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "unknown@example.com", "password": "wrong"},
        ).status_code
        == 429
    )


def test_deep_links_load_html_but_missing_assets_and_api_paths_stay_404(workspace):
    _, client = workspace
    for path in [
        "/login",
        "/setup",
        "/configurator",
        "/documents",
        "/users",
        "/settings",
        "/missing-page",
    ]:
        response = client.get(path)
        assert (
            response.status_code == 200
            and "text/html" in response.headers["content-type"]
        )
    for path in ["/api/missing", "/assets/missing.js", "/brand/missing.svg"]:
        assert client.get(path).status_code == 404


def test_only_one_administrator_can_be_created_by_concurrent_setup(workspace):
    _, client = workspace

    def attempt(i):
        return client.post(
            "/api/auth/setup", json={**ADMIN, "email": f"first{i}@example.com"}
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(attempt, range(2)))
    assert sorted(results) == [200, 409]


def test_production_can_disable_public_setup_while_readiness_remains_public(tmp_path):
    app = create_app(
        Settings(
            tmp_path,
            f"sqlite:///{(tmp_path / 'studio.sqlite').as_posix()}",
            setup_enabled=False,
        )
    )
    with TestClient(app, headers=HEADERS) as client:
        assert client.get("/api/auth/status").json() == {
            "setup_required": True,
            "setup_enabled": False,
            "mail_enabled": False,
        }
        assert client.post("/api/auth/setup", json=ADMIN).status_code == 403
        assert client.get("/api/ready").json() == {"status": "ok"}
        assert client.get("/api/health").status_code == 401


def test_only_configured_reverse_proxy_can_supply_client_ip():
    from starlette.requests import Request
    from backend.features.auth.handler import client_ip

    def request(peer):
        return Request(
            {
                "type": "http",
                "client": (peer, 1234),
                "headers": [(b"x-forwarded-for", b"203.0.113.12")],
            }
        )

    settings = Settings(Path("."), "sqlite://", trusted_proxies=("127.0.0.2",))
    assert client_ip(request("127.0.0.2"), settings) == "203.0.113.12"
    assert client_ip(request("127.0.0.3"), settings) == "127.0.0.3"


def test_tool_access_is_assigned_validated_and_enforced(workspace):
    app, client = workspace
    setup(client)
    invalid = client.post("/api/users", json={**MEMBER, "tools": ["unknown"]})
    assert invalid.status_code == 422
    created = client.post("/api/users", json={**MEMBER, "tools": ["pallet"]})
    assert created.status_code == 200
    assert created.json()["tools"] == ["pallet"]
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"email": MEMBER["email"], "password": MEMBER["password"]}).status_code == 200
    assert client.get("/api/auth/me").json()["tools"] == ["pallet"]
    assert client.post("/api/layout", json={}).status_code == 403
    assert client.put("/api/projects/missing/tools/configurator", json={"revision": 0, "settings": {}}).status_code == 403
