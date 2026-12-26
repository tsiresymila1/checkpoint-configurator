import base64
import hashlib
import hmac
import json
import time

import httpx
import pytest
from test_auth import ADMIN, MEMBER, setup
from test_auth import workspace as workspace  # noqa: PLC0414

from backend.features.finance import router as finance

SECRET = "s" * 40
PATH = "/api/finance/reports/profitandloss?filter_by=TransactionDate.CustomDate&from_date=2026-10-01"


@pytest.fixture
def zoho(monkeypatch):
    for name, value in {
        "ZOHO_BOOKS_CLIENT_ID": "client", "ZOHO_BOOKS_CLIENT_SECRET": "hidden-secret", "ZOHO_BOOKS_REFRESH_TOKEN": "hidden-refresh",
        "ZOHO_BOOKS_ORG_ID": "42", "BOOKS_TAB_SECRET": SECRET,
    }.items():
        monkeypatch.setenv(name, value)
    monkeypatch.delenv("ZOHO_BOOKS_DC", raising=False)
    finance.books.clear()
    calls, state, client = [], {"token": 200, "report": [200], "body": {"code": 0, "profit_and_loss": []}}, httpx.AsyncClient

    def handler(request):
        calls.append(request)
        if request.url.host == "accounts.zoho.com":
            return httpx.Response(state["token"], json={"access_token": f"access-{len(calls)}"} if state["token"] == 200 else {})
        status = state["report"].pop(0) if len(state["report"]) > 1 else state["report"][0]
        if status == 0:
            raise httpx.ConnectError("down", request=request)
        return httpx.Response(status, json=state["body"])

    monkeypatch.setattr(finance.httpx, "AsyncClient", lambda **kw: client(transport=httpx.MockTransport(handler), **kw))
    yield calls, state
    finance.books.clear()


def give(client):
    me = client.get("/api/auth/me").json()
    tools = [*me["tools"], "finance"]
    assert client.patch(f"/api/users/{me['id']}", json={"name": ADMIN["name"], "role": "admin", "is_active": True, "tools": tools}).status_code == 200


def jwt(secret=SECRET, header=None, **claims):
    def part(value):
        return base64.urlsafe_b64encode(json.dumps(value).encode()).rstrip(b"=").decode()

    body = {"organization_id": "42", "user_id": "7", "token_type": "access", "exp": time.time() + 60, **claims}
    text = f"{part(header or {'alg': 'HS256', 'typ': 'JWT'})}.{part(body)}"
    return text + "." + base64.urlsafe_b64encode(hmac.new(secret.encode(), text.encode(), hashlib.sha256).digest()).rstrip(b"=").decode()


def test_only_who_was_given_the_right_reads_the_figures(workspace, zoho):
    app, client = workspace
    assert client.get(PATH).status_code == 401
    setup(client)
    assert client.get(PATH).status_code == 403  # an administrator too
    give(client)
    assert client.get(PATH).json()["code"] == 0
    client.post("/api/users", json={**MEMBER, "tools": ["chat"]})
    client.post("/api/auth/logout")
    client.post("/api/auth/login", json={"email": MEMBER["email"], "password": MEMBER["password"]})
    assert client.get(PATH).status_code == 403


def test_the_report_is_read_once_with_the_server_key(workspace, zoho):
    app, client = workspace
    setup(client)
    give(client)
    first, second = client.get(PATH), client.get(PATH)
    assert first.status_code == second.status_code == 200
    calls, _ = zoho
    assert len(calls) == 2  # one token, one report: the second time comes from memory
    assert str(calls[1].url).startswith("https://www.zohoapis.com/books/v3/reports/profitandloss?organization_id=42&")
    assert calls[1].headers["authorization"] == "Zoho-oauthtoken access-1"
    assert "hidden" not in first.text and "access-1" not in first.text


def test_an_ended_token_is_renewed_once(workspace, zoho):
    app, client = workspace
    setup(client)
    give(client)
    zoho[1]["report"] = [401, 200]
    assert client.get(PATH).status_code == 200
    assert [c.url.host for c in zoho[0]] == ["accounts.zoho.com", "www.zohoapis.com"] * 2


@pytest.mark.parametrize(("change", "status"), [
    ({"token": 400}, 502), ({"report": [401]}, 502), ({"report": [500]}, 502), ({"report": [429]}, 503), ({"report": [0]}, 502), ({"body": {"code": 57}}, 502),
])
def test_a_zoho_problem_is_explained_and_not_kept(workspace, zoho, change, status):
    app, client = workspace
    setup(client)
    give(client)
    good = dict(zoho[1])
    zoho[1].update(change)
    response = client.get(PATH)
    assert response.status_code == status
    assert "Zoho" in response.json()["detail"] and "hidden" not in response.text
    zoho[1].update(good)
    zoho[1]["report"] = [200]
    assert client.get(PATH).status_code == 200


def test_only_the_five_reports_and_their_options(workspace, zoho, monkeypatch):
    app, client = workspace
    setup(client)
    give(client)
    assert client.get("/api/finance/reports/balancesheet").status_code == 404
    assert client.get("/api/finance/reports/cashflow?organization_id=1").status_code == 422
    assert client.get("/api/finance/reports/cashflow?from_date=a%26b").status_code == 422
    assert zoho[0] == []
    monkeypatch.delenv("ZOHO_BOOKS_REFRESH_TOKEN")
    assert client.get("/api/finance/reports/cashflow").status_code == 503


def test_the_zoho_books_tab_opens_with_its_signed_token(workspace, zoho, monkeypatch):
    app, client = workspace
    ask = lambda token: client.get(PATH, headers={"Authorization": f"Bearer {token}"}).status_code
    good = jwt()
    assert ask(good) == 200
    bad = [
        "", "a.b", "é.b.c", good[:-3] + "abc", jwt(secret="x" * 40), jwt(exp=time.time() - 1), jwt(exp="soon"), jwt(organization_id="43"),
        jwt(token_type="refresh"), jwt(header={"alg": "none"}), good.rsplit(".", 1)[0] + ".",
    ]
    for token in bad:
        assert client.get(PATH, headers={"Authorization": ("Bearer " + token).encode()}).status_code == 401, token
    # Without a secret of 32 characters, no token opens anything.
    monkeypatch.setenv("BOOKS_TAB_SECRET", "")
    assert ask(jwt(secret="")) == 401
    # A refused token does not fall back on the Studio sign-in.
    setup(client)
    give(client)
    assert ask("a.b.c") == 401
