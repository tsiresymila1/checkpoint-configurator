from sqlmodel import Session

from backend.features.jobs.models import Job, JobAccess


def test_a_job_shows_its_client(admin, new_job):
    job = new_job()
    page = admin.get(f"/api/jobs/{job['id']}").json()
    assert page["client"]["name"] == "Example Foods"
    assert page["designs"] == page["team"] == []


def test_the_list_is_searched_and_paged(admin, new_job):
    new_job("D-0001", "Racking", "Example Foods")
    new_job("D-0002", "Conveyor", "Sample Parts")
    assert admin.get("/api/jobs?size=1").json()["total"] == 2
    assert len(admin.get("/api/jobs?size=1&page=2").json()["items"]) == 1
    found = admin.get("/api/jobs?search=sample conv").json()
    assert [row["deal"] for row in found["items"]] == ["D-0002"]
    assert admin.get("/api/jobs?search=%25").json()["total"] == 0


def test_a_deal_number_is_used_once(admin, new_job):
    first, second = new_job("D-0001"), new_job("D-0002")
    change = {"client_id": second["client"]["id"], "deal": first["deal"], "name": "Copy"}
    assert admin.put(f"/api/jobs/{second['id']}", json=change).status_code == 409


def test_a_member_opens_only_the_jobs_given_to_them(app, sign_in, new_job):
    given, other = new_job("D-0001"), new_job("D-0002")
    user_id, member = sign_in("member")
    assert member.get("/api/jobs").json()["total"] == 0
    with Session(app.state.engine) as session:
        session.add(JobAccess(job_id=given["id"], user_id=user_id))
        session.commit()
    assert [row["id"] for row in member.get("/api/jobs").json()["items"]] == [given["id"]]
    assert member.get(f"/api/jobs/{given['id']}").status_code == 200
    assert member.get(f"/api/jobs/{other['id']}").status_code == 404
    assert member.post(f"/api/jobs/{other['id']}/stages/standard").status_code == 404


def test_only_an_administrator_creates_a_job(sign_in, new_job):
    client_id = new_job()["client"]["id"]
    _, member = sign_in("member")
    job = {"client_id": client_id, "deal": "D-9", "name": "Racking"}
    assert member.post("/api/jobs", json=job).status_code == 403
    assert member.get("/api/clients").status_code == 403


def test_a_new_client_is_created_with_its_first_job_and_only_once(admin, new_job):
    new_job("D-0001", client="Example Foods")
    job = {"new_client": "Sample Parts", "deal": "D-0001", "name": "Racking"}
    assert admin.post("/api/jobs", json=job).status_code == 409
    assert [c["name"] for c in admin.get("/api/clients").json()] == ["Example Foods"]
    first = admin.post("/api/jobs", json=job | {"deal": "D-0002"}).json()
    second = admin.post("/api/jobs", json=job | {"deal": "D-0003", "new_client": "sample parts"}).json()
    assert first["client"] == second["client"]


def test_a_job_needs_a_client(admin):
    assert admin.post("/api/jobs", json={"deal": "D-1", "name": "Racking"}).status_code == 404


def test_a_project_loaded_from_zoho_keeps_its_deal(app, admin):
    job = {"new_client": "Example Foods", "deal": "D-0001", "name": "Racking", "crm_id": "5886157"}
    created = admin.post("/api/jobs", json=job)
    assert created.status_code == 201, created.text
    again = admin.post("/api/jobs", json=job | {"deal": "D-0002"})
    assert again.status_code == 409  # the same deal, even under another number
    change = {"client_id": created.json()["client"]["id"], "deal": "D-0003", "name": "Racking 2"}
    assert admin.put(f"/api/jobs/{created.json()['id']}", json=change).status_code == 200
    with Session(app.state.engine) as session:
        assert session.get(Job, created.json()["id"]).crm_id == "5886157"


def test_a_project_can_be_delivered_without_a_known_date(admin, new_job):
    job = new_job()
    page = f"/api/jobs/{job['id']}"
    change = {"client_id": job["client"]["id"], "deal": job["deal"], "name": job["name"]}
    old = admin.put(page, json=change | {"delivered": True}).json()
    assert (old["delivered"], old["delivered_on"]) == (True, None)
    dated = admin.put(page, json=change | {"delivered_on": "2024-05-01"}).json()
    assert (dated["delivered"], dated["delivered_on"]) == (True, "2024-05-01")
    assert admin.put(page, json=change).json()["delivered"] is False
