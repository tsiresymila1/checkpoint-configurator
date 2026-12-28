"""Invitations, and what the administrator of a client can do for colleagues."""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from backend.features.users.models import User

PASSWORD = "My own password 1"


@pytest.fixture
def invite(admin):
    def create(role="client_admin", **more):
        payload = {"name": "Camille", "email": f"{role}.new@example.com", "role": role} | more
        return admin.post("/api/accounts", json=payload)

    return create


@pytest.fixture
def camille(app, new_job, sign_in):
    """The administrator of Example Foods."""
    job = new_job()
    user_id, browser = sign_in("client_admin")
    with Session(app.state.engine) as session:
        session.get(User, user_id).client_id = job["client"]["id"]
        session.commit()
    return user_id, browser, job


def test_an_invited_person_chooses_a_password_once(app, admin, invite, new_job):
    link = invite(client_id=new_job()["client"]["id"]).json()
    assert admin.get("/api/accounts").json()[0]["status"] == "invited"
    browser = TestClient(app, headers={"X-Requested-With": "checkpoint"})
    assert browser.post("/api/invitations/open", json={"token": link["token"]}).json()["name"] == "Camille"
    use = {"token": link["token"], "password": PASSWORD}
    assert browser.post("/api/invitations/password", json=use).status_code == 204
    assert browser.post("/api/invitations/password", json=use).status_code == 404
    login = {"email": "client_admin.new@example.com", "password": PASSWORD}
    assert browser.post("/api/auth/login", json=login).status_code == 200
    assert admin.get("/api/accounts").json()[0]["status"] == "active"


def test_the_rules_of_an_invitation(invite, new_job):
    assert invite().status_code == 422  # a client without a company
    assert invite("supplier").status_code == 201
    assert invite("supplier").status_code == 409  # the same email
    assert invite("admin").status_code == 422  # the team is created on the Users page


def test_a_disabled_account_is_signed_out(admin, sign_in):
    user_id, browser = sign_in("supplier")
    change = {"name": "Sam", "role": "supplier", "is_active": False}
    assert admin.put(f"/api/accounts/{user_id}", json=change).json()[0]["status"] == "disabled"
    assert browser.get("/api/my").status_code == 401


def test_a_client_administrator_manages_only_the_company(admin, camille, invite, new_job):
    user_id, browser, job = camille
    other = new_job("D-2", client="Other Company")
    colleague = {"name": "Jordan", "email": "jordan@example.com", "role": "client_user"}
    created = browser.post("/api/my/team", json=colleague | {"job_ids": [job["id"], other["id"]]})
    assert created.status_code == 201
    team = {row["name"]: row for row in browser.get("/api/my/team").json()}
    assert team["Jordan"]["job_ids"] == [job["id"]]  # never a project of another company
    assert team["Jordan"]["client_id"] == job["client"]["id"]
    partner = colleague | {"email": "p@example.com", "role": "supplier"}
    assert browser.post("/api/my/team", json=partner).status_code == 403

    stranger = invite(client_id=other["client"]["id"]).json()["user_id"]
    change = {"name": "X", "role": "client_user"}
    assert browser.put(f"/api/my/team/{stranger}", json=change).status_code == 404
    assert browser.post(f"/api/my/team/{stranger}/link").status_code == 404
    assert browser.put(f"/api/my/team/{user_id}", json=change).status_code == 422


def test_a_client_administrator_cannot_take_the_account_of_a_colleague(app, admin, camille, sign_in):
    _, browser, job = camille
    colleague, _ = sign_in("client_user")
    with Session(app.state.engine) as session:
        session.get(User, colleague).client_id = job["client"]["id"]
        session.commit()
    assert browser.post(f"/api/my/team/{colleague}/link").status_code == 403
    assert admin.post(f"/api/accounts/{colleague}/link").status_code == 200


@pytest.mark.parametrize("role", ["client_user", "supplier", "subcontractor"])
def test_only_a_client_administrator_has_the_team_page(sign_in, role):
    assert sign_in(role)[1].get("/api/my/team").status_code == 403
