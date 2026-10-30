import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from backend.app import create_app


def login_setup(client):
    client.headers["X-Requested-With"] = "checkpoint"
    response = client.post(
        "/api/auth/setup",
        json={
            "name": "Test admin",
            "email": "admin@example.com",
            "password": "Testing password 123!",
        },
    )
    assert response.status_code == 200


from backend.core.config import Settings
from backend.core.transactions import transactional
from backend.features.projects.models import Project


def settings_for(path):
    return Settings(path, f"sqlite:///{(path / 'studio.sqlite').as_posix()}")


def test_existing_sqlite_records_are_read_and_updated_without_recreation(tmp_path):
    with sqlite3.connect(tmp_path / "studio.sqlite") as db:
        db.executescript("""
            CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT,brief TEXT,requirements TEXT);
            CREATE TABLE documents(id TEXT PRIMARY KEY,project_id TEXT,name TEXT,kind TEXT,status TEXT,detail TEXT,bytes INTEGER,extracted TEXT);
            CREATE TABLE usage(id TEXT PRIMARY KEY,month TEXT,state TEXT,input_tokens INTEGER DEFAULT 0,output_tokens INTEGER DEFAULT 0);
        """)
        requirements = [
            dict(
                key="height",
                value=9,
                source="Manual",
                page=None,
                evidence="",
                confirmed=True,
            )
        ]
        db.execute(
            "INSERT INTO projects VALUES(?,?,?,?)",
            ("existing", "Existing project", "Keep this", json.dumps(requirements)),
        )
        db.execute(
            "INSERT INTO documents VALUES(?,?,?,?,?,?,?,?)",
            (
                "file-id",
                "existing",
                "brief.txt",
                "TXT",
                "ready",
                "Text",
                4,
                "Private text",
            ),
        )
    (tmp_path / "file-id").write_bytes(b"keep")
    with TestClient(create_app(settings_for(tmp_path))) as client:
        login_setup(client)
        project = client.get("/api/projects/existing").json()
        assert project["requirements"] == requirements
        assert project["documents"][0]["name"] == "brief.txt"
        assert "extracted" not in project["documents"][0]
        response = client.put(
            "/api/projects/existing", json={**project, "name": "Updated"}
        )
        assert response.status_code == 200
        assert client.get("/api/projects/existing").json()["brief"] == "Keep this"
    assert (tmp_path / "file-id").read_bytes() == b"keep"
    with sqlite3.connect(tmp_path / "studio.sqlite") as db:
        assert (
            json.loads(db.execute("SELECT requirements FROM projects").fetchone()[0])
            == requirements
        )


def test_app_factories_have_isolated_engines_and_sessions(tmp_path):
    with (
        TestClient(create_app(settings_for(tmp_path / "one"))) as one,
        TestClient(create_app(settings_for(tmp_path / "two"))) as two,
    ):
        login_setup(one)
        login_setup(two)
        pid = one.post("/api/projects").json()["id"]
        assert one.get(f"/api/projects/{pid}").status_code == 200
        assert two.get(f"/api/projects/{pid}").status_code == 404


def test_transaction_decorator_rolls_back_flushed_writes(tmp_path):
    app = create_app(settings_for(tmp_path))

    @transactional
    def failing_write(session):
        session.add(Project(id="rollback-test"))
        session.flush()
        raise ValueError("Stop this transaction")

    with TestClient(app), Session(app.state.engine) as session:
        with pytest.raises(ValueError):
            failing_write(session)
        assert session.exec(select(Project)).all() == []


def test_concurrent_uploads_cannot_exceed_document_cap(tmp_path):
    with TestClient(create_app(settings_for(tmp_path))) as client:
        login_setup(client)
        pid = client.post("/api/projects").json()["id"]

        def upload(i):
            return client.post(
                f"/api/projects/{pid}/documents", files={"file": (f"{i}.txt", b"text")}
            ).status_code

        with ThreadPoolExecutor(max_workers=6) as pool:
            results = list(pool.map(upload, range(12)))
        assert results.count(200) == 10
        assert results.count(413) == 2
        docs = client.get(f"/api/projects/{pid}").json()["documents"]
        assert len(docs) == 10
        assert all((tmp_path / doc["id"]).exists() for doc in docs)


def test_upload_database_failure_removes_written_file(tmp_path, monkeypatch):
    app = create_app(settings_for(tmp_path))
    with TestClient(app) as client:
        login_setup(client)
        pid = client.post("/api/projects").json()["id"]

        def fail_commit(self):
            raise RuntimeError("Simulated database failure")

        with monkeypatch.context() as patch:
            patch.setattr(Session, "commit", fail_commit)
            with pytest.raises(RuntimeError):
                client.post(
                    f"/api/projects/{pid}/documents",
                    files={"file": ("test.txt", b"text")},
                )
        assert client.get(f"/api/projects/{pid}").json()["documents"] == []
        assert not [p for p in tmp_path.iterdir() if p.suffix != ".sqlite"]
