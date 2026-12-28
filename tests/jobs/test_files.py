import os
import re
import time
from pathlib import Path
from uuid import uuid4

import pytest

from backend.features.jobs.files import schemas, storage

PDF = b"%PDF-1.7 example"


@pytest.fixture
def job(new_job):
    return f"/api/jobs/{new_job()['id']}"


def send(browser, job, name="Plan.pdf", content=PDF, pieces=2, **more):
    upload, size = uuid4().hex, len(content) // pieces + 1
    for offset in range(0, len(content), size):
        url = f"{job}/files/uploads/{upload}?offset={offset}"
        assert browser.put(url, content=content[offset : offset + size]).status_code == 200
    return browser.post(f"{job}/files", json={"upload_id": upload, "name": name, "category": "Sketches"} | more)


def on_disk(tmp_path):
    return [path for path in (tmp_path / "job-files").rglob("*") if path.is_file()]


def test_a_file_sent_in_pieces_is_whole_and_hidden(admin, job):
    file = send(admin, job).json()[0]
    assert (file["name"], file["bytes"], file["status"], file["added_by"]) == ("Plan.pdf", len(PDF), "hidden", "Admin")
    answer = admin.get(f"{job}/files/{file['id']}/content")
    assert answer.content == PDF
    assert answer.headers["content-disposition"].startswith("inline")
    assert admin.get(job).json()["files"] == [file]


def test_a_file_is_published_renamed_hidden_and_deleted(admin, job, tmp_path):
    url = f"{job}/files/{send(admin, job).json()[0]['id']}"
    file = admin.put(url, json={"name": "Final plan", "category": "Sketches", "published": True}).json()[0]
    assert (file["name"], file["status"], bool(file["published_on"])) == ("Final plan.pdf", "published", True)
    file = admin.put(url, json={"name": "Final plan.pdf", "category": "Videos"}).json()[0]
    assert (file["status"], file["published_on"]) == ("hidden", None)
    assert admin.delete(url).json() == []
    assert on_disk(tmp_path) == []


def test_only_known_types_are_accepted_and_only_safe_ones_are_shown(admin, job):
    assert send(admin, job, "page.html").status_code == 415
    model = send(admin, job, "Rack.glb").json()[0]
    assert admin.get(f"{job}/files/{model['id']}/content").headers["content-disposition"].startswith("attachment")


def test_a_broken_or_empty_upload_is_refused(admin, job):
    url = f"{job}/files/uploads/{uuid4().hex}"
    assert admin.put(f"{url}?offset=5", content=b"later").status_code == 409
    assert send(admin, job, content=b"").status_code == 409


def test_a_file_stays_with_its_job_and_its_sender(admin, sign_in, job, new_job):
    other = f"/api/jobs/{new_job('D-2')['id']}"
    file = send(admin, job).json()[0]["id"]
    assert admin.get(f"{other}/files/{file}/content").status_code == 404
    user_id, member = sign_in("member")
    assert member.get(f"{job}/files/{file}/content").status_code == 404
    admin.put(f"{job}/team/{user_id}")
    assert member.get(f"{job}/files/{file}/content").status_code == 200
    upload = uuid4().hex
    admin.put(f"{job}/files/uploads/{upload}?offset=0", content=PDF)
    stolen = {"upload_id": upload, "name": "a.pdf", "category": "Sketches"}
    assert member.post(f"{job}/files", json=stolen).status_code == 409


def test_an_abandoned_upload_is_forgotten(admin, job, tmp_path):
    admin.put(f"{job}/files/uploads/{uuid4().hex}?offset=0", content=PDF)
    old = time.time() - storage.ABANDONED_AFTER - 60
    os.utime(on_disk(tmp_path)[0], (old, old))
    send(admin, job)
    assert len(on_disk(tmp_path)) == 1


def test_a_full_server_refuses_files(admin, job, monkeypatch):
    monkeypatch.setattr(storage, "KEEP_FREE", 10**18)
    assert admin.put(f"{job}/files/uploads/{uuid4().hex}?offset=0", content=PDF).status_code == 507


def test_the_screen_and_the_server_know_the_same_files():
    screen = Path("src/features/jobs/files/file-kinds.ts").read_text("utf-8")
    assert re.findall(r'^  "(.+)",$', screen, re.M) == list(schemas.Category.__args__)
    assert set(re.search(r'"(\.pdf,.+)"', screen)[1].split(",")) == storage.ACCEPTED
