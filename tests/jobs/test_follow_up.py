"""Problems, payments, instructions, history and orders: what the team writes and what each role reads."""

import pytest
from sqlmodel import Session

from backend.features.jobs.models import JobAccess
from backend.features.users.models import User

PNG = b"\x89PNG picture"


@pytest.fixture
def job(new_job):
    return new_job()


@pytest.fixture
def person(app, sign_in, job):
    def create(role, opened=True):
        user_id, browser = sign_in(role)
        with Session(app.state.engine) as session:
            if role.startswith("client"):
                session.get(User, user_id).client_id = job["client"]["id"]
            if opened:
                session.add(JobAccess(job_id=job["id"], user_id=user_id))
            session.commit()
        return user_id, browser

    return create


def upload(browser, address, name="photo.png", data=PNG):
    upload_id = "a" * 32
    answer = browser.put(f"{address}/uploads/{upload_id}?offset=0", content=data, headers={"Content-Type": "application/octet-stream"})
    assert answer.status_code == 200, answer.text
    return {"name": name, "upload_id": upload_id}


def test_a_problem_goes_back_and_forth(admin, person, job):
    _, client = person("client_user")
    report = {"zone": "Aisle 4", "text": "A beam is bent", "photo": upload(client, "/api/my")}
    issue = client.post(f"/api/my/jobs/{job['id']}/issues", json=report).json()["issues"][0]
    assert (issue["waiting_for"], issue["photo"]) == ("team", "photo.png")
    assert client.get(f"/api/my/issues/{issue['id']}/photo").content == PNG
    assert [row["issues"][0]["zone"] for row in admin.get("/api/jobs/inbox").json()] == ["Aisle 4"]

    team = f"/api/jobs/{job['id']}/issues/{issue['id']}"
    assert admin.get(f"{team}/photo").content == PNG
    assert admin.post(f"{team}/messages", json={"text": "Which level?"}).json()[0]["waiting_for"] == "client"
    assert admin.get("/api/jobs/inbox").json() == []
    message = f"/api/my/issues/{issue['id']}/messages"
    assert client.post(message, json={"text": "Level 2"}).json()["issues"][0]["waiting_for"] == "team"
    closed = admin.put(f"{team}/resolved", json={"resolved": True, "text": "Replaced"}).json()[0]
    assert (closed["resolved"], [m["text"] for m in closed["messages"]]) == (True, ["Which level?", "Level 2", "Replaced"])
    assert client.post(message, json={"text": "Bent again"}).json()["issues"][0]["resolved"] is False


def test_only_the_author_and_the_company_administrator_read_a_problem(person, job):
    _, author = person("client_user")
    author.post(f"/api/my/jobs/{job['id']}/issues", json={"text": "A beam is bent"})
    issue = author.get("/api/my").json()["issues"][0]["id"]
    assert len(person("client_admin", opened=False)[1].get("/api/my").json()["issues"]) == 1
    _, other = person("subcontractor")
    assert other.get("/api/my").json()["issues"] == []
    assert other.post(f"/api/my/issues/{issue}/messages", json={"text": "Hello"}).status_code == 404


def test_a_payment_holds_its_stage_and_partners_never_see_it(admin, person, job):
    url = f"/api/jobs/{job['id']}"
    stage = admin.post(f"{url}/stages", json={"name": "Installation"}).json()[0]
    payment = {"label": "Deposit", "cents": 1250000, "due_on": "2020-01-01", "stage_id": stage["id"]}
    saved = admin.post(f"{url}/payments", json=payment).json()[0]
    assert saved["state"] == "late"
    done = {"name": "Installation", "done_on": "2026-01-02"}
    assert admin.put(f"{url}/stages/{stage['id']}", json=done).status_code == 409
    assert len(person("client_user")[1].get("/api/my").json()["payments"]) == 1
    assert person("supplier")[1].get("/api/my").json()["payments"] == []
    assert admin.put(f"{url}/payments/{saved['id']}", json=payment | {"paid_on": "2026-01-01"}).json()[0]["state"] == "paid"
    assert admin.put(f"{url}/stages/{stage['id']}", json=done).status_code == 200
    assert admin.delete(f"{url}/stages/{stage['id']}").status_code == 200
    assert admin.delete(f"{url}/payments/{saved['id']}").json() == []


def test_instructions_and_history_are_read_once_published(admin, person, job):
    url = f"/api/jobs/{job['id']}"
    note = {"title": "Load limit", "text": "1000 kg a level", "important": True}
    note_id = admin.post(f"{url}/notes", json=note).json()[0]["id"]
    event = {"happened_on": "2026-05-02", "kind": "Installation", "title": "Racking installed"}
    event["photo"] = upload(admin, f"{url}/files")
    event_id = admin.post(f"{url}/events", json=event).json()[0]["id"]
    _, client = person("client_admin")
    _, partner = person("subcontractor")
    area = client.get("/api/my").json()
    assert (area["notes"], area["events"]) == ([], [])
    assert client.get(f"/api/my/events/{event_id}/photo").status_code == 404

    admin.put(f"{url}/notes/{note_id}", json=note | {"published": True})
    admin.put(f"{url}/events/{event_id}", json=event | {"photo": None, "published": True})
    area = client.get("/api/my").json()
    assert [area["notes"][0]["title"], area["events"][0]["photo"]] == ["Load limit", "photo.png"]
    assert client.get(f"/api/my/events/{event_id}/photo").content == PNG
    seen = partner.get("/api/my").json()
    assert (len(seen["notes"]), seen["events"]) == (1, [])
    assert partner.get(f"/api/my/events/{event_id}/photo").status_code == 404


def test_an_order_opens_only_its_files(admin, person, job):
    url = f"/api/jobs/{job['id']}"
    ids = {}
    for name in ("Beam.pdf", "Other.pdf"):
        file = upload(admin, f"{url}/files", name) | {"category": "As-built drawings", "published": True}
        ids |= {row["name"]: row["id"] for row in admin.post(f"{url}/files", json=file).json()}
    admin.post(f"{url}/stages/standard")
    supplier_id, supplier = person("supplier", opened=False)
    assert supplier.get("/api/my").json()["jobs"] == []
    order = {"supplier_id": supplier_id, "number": "PO-1", "file_ids": [ids["Beam.pdf"]]}
    saved = admin.post(f"{url}/orders", json=order).json()[0]
    area = supplier.get("/api/my").json()
    assert [file["name"] for file in area["files"]] == ["Beam.pdf"]
    assert (area["jobs"][0]["by_order"], area["jobs"][0]["stages"]) == (True, [])
    assert supplier.get(f"/api/my/files/{ids['Other.pdf']}/content").status_code == 404
    assert supplier.post(f"/api/my/orders/{saved['id']}/confirm").json()["orders"][0]["status"] == "confirmed"
    assert admin.delete(f"{url}/files/{ids['Beam.pdf']}").status_code == 200
    assert admin.delete(f"{url}/orders/{saved['id']}").json() == []
    assert supplier.get("/api/my").json()["jobs"] == []


def test_a_document_sent_by_a_client_waits_for_the_team(admin, person, job):
    _, client = person("client_user")
    sent = client.post(f"/api/my/jobs/{job['id']}/files", json=upload(client, "/api/my", "Plan.pdf"))
    assert (sent.status_code, sent.json()["files"]) == (201, [])
    waiting = admin.get("/api/jobs/inbox").json()[0]["files"][0]
    assert (waiting["name"], waiting["status"], waiting["added_by"]) == ("Plan.pdf", "pending", "client_user")


def test_a_memo_is_private(person, job):
    _, one = person("client_user")
    _, two = person("client_admin")
    memo = f"/api/my/jobs/{job['id']}/memo"
    one.put(memo, json={"text": "Call Monday"})
    assert (one.get(memo).json()["text"], two.get(memo).json()["text"]) == ("Call Monday", "")
