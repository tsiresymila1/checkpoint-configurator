"""The activity log, and an administrator who opens the client area as someone else."""

from tests.jobs.conftest import PASSWORD


def lines(admin, search=""):
    return [(row["person"], row["what"]) for row in admin.get("/api/activity", params={"search": search}).json()["items"]]


def test_an_administrator_sees_the_area_as_a_client_and_comes_back(admin, sign_in):
    user_id, _ = sign_in("client_admin")
    assert admin.post(f"/api/accounts/{user_id}/open").status_code == 204
    me = admin.get("/api/auth/me").json()
    assert (me["role"], me["opened_by"]) == ("client_admin", "Admin")
    assert admin.get("/api/my").status_code == 200
    assert admin.get("/api/users").status_code == 403  # the rights of the client, not those of the administrator
    assert admin.post("/api/auth/back").status_code == 204
    assert admin.get("/api/auth/me").json()["role"] == "admin"
    assert admin.post("/api/auth/back").status_code == 409
    assert ("Admin", "Opened the client area as client_admin") in lines(admin)


def test_what_stays_private_to_the_person(admin, sign_in, new_job):
    user_id, _ = sign_in("subcontractor")
    job = new_job()
    access = {"name": "Sam", "role": "subcontractor", "job_ids": [job["id"]]}
    admin.put(f"/api/accounts/{user_id}", json=access)
    admin.post(f"/api/accounts/{user_id}/open")
    change = {"current_password": PASSWORD, "new_password": "Another password 1"}
    assert admin.post("/api/auth/password", json=change).status_code == 403
    assert admin.patch("/api/auth/me", json={"name": "Other"}).status_code == 403
    assert admin.get(f"/api/my/jobs/{job['id']}/memo").status_code == 403


def test_the_team_is_never_opened(admin, sign_in):
    user_id, member = sign_in("member")
    client_id, _ = sign_in("client_user")
    assert admin.post(f"/api/accounts/{user_id}/open").status_code == 404
    assert member.post(f"/api/accounts/{client_id}/open").status_code == 403


def test_a_removed_administrator_loses_the_session_opened_as_a_client(app, admin, sign_in):
    second, browser = sign_in("member")
    change = {"name": "Second", "role": "admin", "is_active": True}
    admin.patch(f"/api/users/{second}", json=change)
    browser.post("/api/auth/login", json={"email": "member@example.com", "password": PASSWORD})
    client_id, _ = sign_in("client_user")
    assert browser.post(f"/api/accounts/{client_id}/open").status_code == 204
    admin.patch(f"/api/users/{second}", json=change | {"role": "member"})
    assert browser.get("/api/my").status_code == 401


def test_the_activity_is_searched_and_only_for_administrators(admin, sign_in):
    _, client = sign_in("supplier")
    assert lines(admin, "signed supplier") == [("supplier", "Signed in")]
    assert lines(admin, "nobody") == []
    assert client.get("/api/activity").status_code == 403
