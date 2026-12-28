"""The documents taken from the WorkDrive folder of the deal. Zoho is played by a small fake server."""

import httpx
import pytest

from backend.features.zoho import gateway
from backend.features.zoho.client import ZohoClient


def folder(name):
    return {"id": name, "attributes": {"name": name, "type": "folder"}}


def file(name, version="1"):
    return {"id": f"id-{name}", "attributes": {"name": name, "type": "pdf", "modified_time_in_millisecond": version}}


@pytest.fixture
def drive(monkeypatch):
    """The content of the folders, that a test can change."""
    folders = {
        "root": [folder("Layouts"), folder("Sales")],
        "Layouts": [folder("As Built Layouts")],
        "As Built Layouts": [file("Plan.pdf"), file("Notes.exe"), folder("Old")],
        "Old": [file("Plan A.pdf")],
    }

    def answer(request):
        path = request.url.path
        if request.url.host.startswith("accounts."):
            return httpx.Response(200, json={"access_token": "t", "expires_in": 3600})
        if path.endswith("/Deals"):
            return httpx.Response(200, json={"data": [{"Zoho_WorkDrive": "https://workdrive.zoho.com/folder/root"}]})
        if "/download/" in path:
            return httpx.Response(200, content=b"%PDF fictional")
        return httpx.Response(200, json={"data": folders[path.split("/")[-2]]})

    client = ZohoClient("id", "secret", "refresh", transport=httpx.MockTransport(answer))
    monkeypatch.setattr(gateway, "_client", client)
    return folders


@pytest.fixture
def job(admin):
    payload = {"new_client": "Example Foods", "deal": "D-0001", "name": "Racking", "crm_id": "77"}
    return admin.post("/api/jobs", json=payload).json()


def test_the_new_files_wait_for_the_team(admin, drive, job):
    url = f"/api/jobs/{job['id']}/drive"
    answer = admin.post(url).json()
    assert (answer["added"], answer["skipped"]) == (2, ["Notes.exe"])
    assert {(f["name"], f["status"], f["category"]) for f in answer["files"]} == {
        ("Plan.pdf", "pending", "As-built drawings"),
        ("Plan A.pdf", "pending", "As-built drawings"),
    }
    assert admin.post(url).json()["added"] == 0
    assert len(admin.get("/api/jobs/inbox").json()[0]["files"]) == 2


def test_a_file_that_changes_then_leaves(admin, drive, job):
    url = f"/api/jobs/{job['id']}"
    plan = next(f for f in admin.post(f"{url}/drive").json()["files"] if f["name"] == "Plan.pdf")
    published = {"name": "Plan.pdf", "category": "As-built drawings", "published": True}
    admin.put(f"{url}/files/{plan['id']}", json=published)
    drive["As Built Layouts"][0] = file("Plan.pdf", version="2")
    answer = admin.post(f"{url}/drive").json()
    assert (answer["added"], answer["updated"]) == (0, 1)
    assert next(f for f in answer["files"] if f["id"] == plan["id"])["status"] == "published"
    drive["As Built Layouts"] = []
    answer = admin.post(f"{url}/drive").json()
    assert answer["removed"] == 2
    assert {f["status"] for f in answer["files"]} == {"hidden"}


def test_without_a_deal_or_without_zoho(admin, new_job, monkeypatch):
    monkeypatch.setattr(gateway, "_client", None)
    monkeypatch.setattr(gateway.ZohoClient, "from_env", classmethod(lambda cls: None))
    url = f"/api/jobs/{new_job()['id']}/drive"
    assert admin.post(url).json()["detail"] == "Zoho is not connected on this server."
    monkeypatch.setattr(gateway, "_client", ZohoClient("id", "secret", "refresh"))
    assert admin.post(url).json()["detail"] == "This project does not come from a Zoho deal."
