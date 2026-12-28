import pytest


@pytest.fixture
def new_design(admin):
    return lambda name="Layout A": admin.post("/api/projects", json={"name": name}).json()["id"]


def test_a_design_is_attached_then_detached_and_kept(admin, new_job, new_design):
    url, design = f"/api/jobs/{new_job()['id']}/designs", new_design()
    assert admin.get(f"{url}/choices").json() == [{"id": design, "name": "Layout A"}]
    assert admin.put(f"{url}/{design}").json() == [{"id": design, "name": "Layout A", "can_open": True}]
    assert admin.get(f"{url}/choices").json() == []
    assert admin.delete(f"{url}/{design}").json() == []
    assert admin.get(f"/api/projects/{design}").status_code == 200


def test_a_design_belongs_to_one_job(admin, new_job, new_design):
    first, second, design = new_job("D-1")["id"], new_job("D-2")["id"], new_design()
    admin.put(f"/api/jobs/{first}/designs/{design}")
    assert admin.put(f"/api/jobs/{second}/designs/{design}").status_code == 409
    assert admin.delete(f"/api/jobs/{second}/designs/{design}").status_code == 404


def test_the_design_of_someone_else_stays_private(admin, sign_in, new_job, new_design):
    job, design = new_job()["id"], new_design()
    user_id, member = sign_in("member")
    admin.put(f"/api/jobs/{job}/team/{user_id}")
    assert member.get(f"/api/jobs/{job}/designs/choices").json() == []
    assert member.put(f"/api/jobs/{job}/designs/{design}").status_code == 404
    admin.put(f"/api/jobs/{job}/designs/{design}")
    assert member.get(f"/api/jobs/{job}").json()["designs"][0]["can_open"] is False
    assert member.delete(f"/api/jobs/{job}/designs/{design}").status_code == 404
    assert len(admin.get(f"/api/jobs/{job}").json()["designs"]) == 1
    assert member.get(f"/api/projects/{design}").status_code == 404


def test_an_administrator_detaches_a_design_they_cannot_open(admin, sign_in, new_job):
    job = new_job()["id"]
    user_id, member = sign_in("member")
    admin.put(f"/api/jobs/{job}/team/{user_id}")
    design = member.post("/api/projects", json={"name": "Layout B"}).json()["id"]
    member.put(f"/api/jobs/{job}/designs/{design}")
    assert admin.get(f"/api/projects/{design}").status_code == 404
    assert admin.delete(f"/api/jobs/{job}/designs/{design}").json() == []
