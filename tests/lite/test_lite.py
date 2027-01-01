"""Warehouse Wizard Lite: a study belongs to one account, and the team only reads what was sent."""

import pytest
from sqlmodel import Session

from backend.features.users.models import User

STATE = {"v": 2, "study": {"zones": []}}
STUDY = {"name": "North building", "customer": "Example Foods", "location": "Laval", "state": STATE}
QUANTITIES = {"system": "Single Selective", "positions": 1000, "truck": "single", "trucks": 2, "sqft": 50000, "doors": 5}


@pytest.fixture
def agent(sign_in):
    return sign_in("lite_user")[1]


def test_nobody_opens_lite_without_an_account(app, agent):
    from fastapi.testclient import TestClient

    visitor = TestClient(app, headers={"X-Requested-With": "checkpoint"})
    assert visitor.get("/api/lite/projects").status_code == 401
    assert visitor.post("/api/lite/projects", json=STUDY).status_code == 401
    assert visitor.post("/api/lite/estimate", json=QUANTITIES | {"new_building": True}).status_code == 401


def test_a_study_belongs_to_its_owner(admin, agent):
    made = agent.post("/api/lite/projects", json=STUDY).json()
    assert made["state"] == STATE and made["revision"] == 1
    assert [one["name"] for one in agent.get("/api/lite/projects").json()] == ["North building"]
    address = f"/api/lite/projects/{made['id']}"
    assert admin.get("/api/lite/projects").json() == []
    assert admin.get(address).status_code == admin.delete(address).status_code == 404
    assert agent.delete(address).status_code == 204
    assert agent.get(address).status_code == 404


def test_an_older_window_does_not_erase_a_newer_save(agent):
    address = f"/api/lite/projects/{agent.post('/api/lite/projects', json=STUDY).json()['id']}"
    assert agent.put(address, json=STUDY | {"name": "Second", "revision": 1}).json()["revision"] == 2
    assert agent.put(address, json=STUDY | {"name": "Third", "revision": 1}).status_code == 409
    assert agent.get(address).json()["name"] == "Second"


def test_a_study_too_large_is_refused(agent):
    assert agent.post("/api/lite/projects", json=STUDY | {"state": {"x": "a" * 1_600_000}}).status_code == 422


def test_the_team_reads_a_study_once_sent_and_as_it_was(admin, agent):
    made = agent.post("/api/lite/projects", json=STUDY).json()
    received = f"/api/lite/received/{made['id']}"
    assert admin.get("/api/lite/received").json() == [] and admin.get(received).status_code == 404
    assert agent.post(f"/api/lite/projects/{made['id']}/send").json()["sent_at"]
    agent.put(f"/api/lite/projects/{made['id']}", json=STUDY | {"name": "Changed since", "revision": 1})
    assert admin.get("/api/lite/received").json()[0]["sender"]["email"] == "lite_user@example.com"
    assert admin.get(received).json()["name"] == "North building"
    assert agent.get("/api/lite/received").status_code == 403


def test_a_range_never_shows_a_price_and_never_makes_one_up(admin, agent):
    ask = lambda new: agent.post("/api/lite/estimate", json=QUANTITIES | {"new_building": new}).json()  # noqa: E731
    assert all(section["low"] is None for section in ask(True)["sections"]) and not ask(True)["complete"]
    assert agent.get("/api/lite/rates").status_code == 403
    rates = {"racking": {"Single Selective": 100}, "trucks": {"single": 50000}, "installation": 10, "below": 10, "above": 20}
    assert admin.put("/api/lite/rates", json=rates).json()["installation"] == 10
    existing = ask(False)
    assert existing["complete"] and [one["id"] for one in existing["sections"]] == ["racking", "trucks"]
    assert existing["sections"][0] == {"id": "racking", "low": 99000, "high": 135000}
    new = ask(True)
    assert not new["complete"] and new["low"] == existing["low"]


def test_the_postal_code_chooses_the_prices_of_its_region(admin, agent):
    region = {"name": "Quebec", "postal": ["G", "H", "J"], "building": 100, "slab": 10, "source": "Builder A", "on": "2027-01-04"}
    city = {"name": "Montreal", "postal": ["H2"], "building": 200, "freight": 50, "source": "Builder B"}
    rates = {"racking": {"Single Selective": 100}, "building": 50, "slab": 5, "dock_door": 1000, "freight": 0, "below": 0, "above": 0}
    assert admin.put("/api/lite/rates", json=rates | {"regions": [region, city]}).status_code == 200
    ask = lambda code: agent.post("/api/lite/estimate", json=QUANTITIES | {"new_building": True, "postal_code": code}).json()  # noqa: E731
    low = lambda answer: {section["id"]: section["low"] for section in answer["sections"]}  # noqa: E731
    assert ask("")["region"] is None and low(ask(""))["building"] == low(ask("V5K 0A1"))["building"] == 2_500_000
    quebec, montreal = ask("g1k 4s5"), ask("H2X-1Y4")
    assert quebec["region"] == {"name": "Quebec", "source": "Builder A", "on": "2027-01-04"}
    assert (low(quebec)["building"], low(quebec)["slab"]) == (5_000_000, 500_000)
    # The longest start wins; what a region has no price for is the general one.
    assert montreal["region"]["name"] == "Montreal"
    assert (low(montreal)["building"], low(montreal)["slab"], low(montreal)["racking"]) == (10_000_000, 250_000, 150_000)
    assert low(montreal)["doors"] == low(ask(""))["doors"]
    for wrong in ([region, region], [region | {"postal": ["12"]}], [region | {"postal": []}], [region | {"on": "soon"}]):
        assert admin.put("/api/lite/rates", json=rates | {"regions": wrong}).status_code == 422


def test_a_lite_account_is_invited_with_its_company(admin):
    person = {"name": "Alex", "email": "alex@example.com", "role": "lite_user", "company": "Example Realty"}
    assert admin.post("/api/accounts", json=person).status_code == 201
    account = admin.get("/api/accounts").json()[0]
    assert (account["company"], account["status"], account["job_ids"]) == ("Example Realty", "invited", [])
    change = {"name": "Alex", "role": "supplier", "is_active": True}
    assert admin.put(f"/api/accounts/{account['id']}", json=change).status_code == 422


def test_an_administrator_opens_an_account_with_its_password(app, admin):
    from fastapi.testclient import TestClient

    first, second = "A first password 1", "A second password 2"
    person = {"name": "Sam Agent", "email": "sam@example.com", "role": "lite_user", "company": "Example Realty"}
    made = admin.post("/api/accounts", json=person | {"password": first})
    assert made.status_code == 201 and made.json()["token"] == ""
    assert admin.get("/api/accounts").json()[0]["status"] == "active"
    agent = TestClient(app, headers={"X-Requested-With": "checkpoint"})
    enter = lambda password: agent.post("/api/auth/login", json={"email": person["email"], "password": password}).status_code  # noqa: E731
    assert enter(first) == 200 and agent.get("/api/lite/projects").status_code == 200
    change = {"name": "Sam Agent", "role": "lite_user", "new_password": second}
    assert admin.put(f"/api/accounts/{made.json()['user_id']}", json=change).status_code == 200
    assert agent.get("/api/lite/projects").status_code == 401
    assert enter(first) == 401 and enter(second) == 200


def test_a_password_replaces_the_link_and_a_short_one_is_refused(admin):
    person = {"name": "Sam Agent", "email": "sam@example.com", "role": "lite_user"}
    assert admin.post("/api/accounts", json=person | {"password": "short"}).status_code == 422
    link = admin.post("/api/accounts", json=person).json()
    assert link["page"] == "/wizard-lite/welcome"
    change = {"name": "Sam Agent", "role": "lite_user", "new_password": "A first password 1"}
    assert admin.put(f"/api/accounts/{link['user_id']}", json=change).json()[0]["status"] == "active"
    assert admin.post("/api/invitations/open", json={"token": link["token"]}).status_code == 404


def test_the_administrator_of_a_client_never_chooses_a_password(admin, sign_in):
    client = admin.post("/api/clients", json={"name": "Example Foods"}).json()
    boss_id, boss = sign_in("client_admin")
    with Session(admin.app.state.engine) as session:
        session.get(User, boss_id).client_id = client["id"]
        session.commit()
    person = {"name": "Ana", "email": "ana@example.com", "role": "client_user", "password": "A first password 1"}
    assert boss.post("/api/my/team", json=person).status_code == 422
    assert boss.post("/api/my/team", json=person | {"password": None}).status_code == 422
    assert boss.post("/api/my/team", json={key: person[key] for key in ("name", "email", "role")}).status_code == 201


def test_a_client_can_have_the_portal_and_lite(app, admin):
    from fastapi.testclient import TestClient

    client = admin.post("/api/clients", json={"name": "Example Foods"}).json()
    person = {"name": "Ana", "email": "ana@example.com", "role": "client_admin", "client_id": client["id"]}
    made = admin.post("/api/accounts", json=person | {"password": "A first password 1", "lite_access": True}).json()
    ana = TestClient(app, headers={"X-Requested-With": "checkpoint"})
    assert ana.post("/api/auth/login", json={"email": person["email"], "password": "A first password 1"}).json()["lite_access"]
    assert ana.get("/api/my").status_code == ana.get("/api/lite/projects").status_code == 200
    change = {"name": "Ana", "role": "client_admin", "lite_access": False}
    assert admin.put(f"/api/accounts/{made['user_id']}", json=change).status_code == 200
    assert ana.get("/api/lite/projects").status_code == 403 and ana.get("/api/my").status_code == 200


def test_only_checkpoint_opens_or_closes_lite(app, admin):
    from fastapi.testclient import TestClient

    client = admin.post("/api/clients", json={"name": "Example Foods"}).json()
    boss = {"name": "Boss", "email": "boss@example.com", "role": "client_admin", "client_id": client["id"]}
    admin.post("/api/accounts", json=boss | {"password": "A first password 1"})
    lea = {"name": "Lea", "email": "lea@example.com", "role": "client_user", "client_id": client["id"], "lite_access": True}
    lea_id = admin.post("/api/accounts", json=lea).json()["user_id"]
    team = TestClient(app, headers={"X-Requested-With": "checkpoint"})
    team.post("/api/auth/login", json={"email": boss["email"], "password": "A first password 1"})
    tom = {"name": "Tom", "email": "tom@example.com", "role": "client_user", "lite_access": True}
    assert team.post("/api/my/team", json=tom).status_code == 201
    assert team.put(f"/api/my/team/{lea_id}", json={"name": "Lea B", "role": "client_user"}).status_code == 200
    rights = {one["name"]: one["lite_access"] for one in admin.get("/api/accounts").json()}
    assert rights["Lea B"] is True and rights["Tom"] is False
