from fastapi.testclient import TestClient
from test_auth import ADMIN, MEMBER, setup
from test_auth import workspace as workspace  # noqa: PLC0414 - register the shared pytest fixture

from backend.app import create_app


def test_shared_workspace_settings_and_revoked_access(workspace):
    app, owner = workspace
    setup(owner)
    member = owner.post("/api/users", json=MEMBER).json()
    project = owner.post("/api/projects").json()
    pid = project["id"]
    with TestClient(app, headers={"X-Requested-With": "checkpoint"}) as editor:
        assert editor.post("/api/auth/login", json=MEMBER).status_code == 200
        assert editor.get(f"/api/projects/{pid}").status_code == 404
        shared = owner.post(
            f"/api/projects/{pid}/members", json={"email": MEMBER["email"]}
        )
        assert shared.status_code == 200
        assert len(shared.json()["members"]) == 1
        assert editor.get("/api/projects").json()[0]["id"] == pid
        assert (
            editor.post(
                f"/api/projects/{pid}/members", json={"email": ADMIN["email"]}
            ).status_code
            == 403
        )
        assert (
            editor.patch(f"/api/projects/{pid}", json={"name": "Take over"}).status_code
            == 403
        )
        assert editor.post(f"/api/projects/{pid}/sample").status_code == 403
        saved = editor.put(
            f"/api/projects/{pid}/tools/configurator",
            json={"revision": 0, "settings": {"length": 92, "height": 24}},
        )
        assert saved.status_code == 200
        assert (
            owner.get(f"/api/projects/{pid}").json()["tool_settings"]["configurator"][
                "height"
            ]
            == 24
        )
        conflict = owner.put(
            f"/api/projects/{pid}/tools/pallet",
            json={"revision": 0, "settings": {"quantity": 12}},
        )
        assert conflict.status_code == 409
        saved = owner.put(
            f"/api/projects/{pid}/tools/pallet",
            json={"revision": 1, "settings": {"quantity": 12}},
        )
        assert saved.status_code == 200
        assert len(saved.json()["tool_settings"]) == 2
        assert (
            owner.delete(f"/api/projects/{pid}/members/{member['id']}").status_code
            == 200
        )
        assert editor.get(f"/api/projects/{pid}").status_code == 404
        assert (
            editor.put(
                f"/api/projects/{pid}/tools/pallet",
                json={"revision": 2, "settings": {}},
            ).status_code
            == 404
        )


def test_settings_are_isolated_and_persist_after_restart(workspace):
    app, client = workspace
    setup(client)
    first = client.post("/api/projects").json()["id"]
    second = client.post("/api/projects").json()["id"]
    assert (
        client.put(
            f"/api/projects/{first}/tools/pallet",
            json={"revision": 0, "settings": {"quantity": 25}},
        ).status_code
        == 200
    )
    assert client.get(f"/api/projects/{second}").json()["tool_settings"] == {}
    with TestClient(
        create_app(app.state.settings), headers={"X-Requested-With": "checkpoint"}
    ) as restarted:
        restarted.post("/api/auth/login", json=ADMIN)
        assert (
            restarted.get(f"/api/projects/{first}").json()["tool_settings"]["pallet"][
                "quantity"
            ]
            == 25
        )


def test_workspace_validation_and_profile(workspace):
    _, client = workspace
    setup(client)
    pid = client.post("/api/projects").json()["id"]
    assert (
        client.put(
            f"/api/projects/{pid}/tools/unknown", json={"revision": 0, "settings": {}}
        ).status_code
        == 404
    )
    assert (
        client.put(
            f"/api/projects/{pid}/tools/pallet",
            json={"revision": 0, "settings": {"large": "x" * 20001}},
        ).status_code
        == 422
    )
    assert client.patch(f"/api/projects/{pid}", json={"name": "  "}).status_code == 422
    assert (
        client.post(
            f"/api/projects/{pid}/members", json={"email": "missing@example.com"}
        ).status_code
        == 404
    )
    assert (
        client.patch("/api/auth/me", json={"name": " New Name "}).json()["name"]
        == "New Name"
    )
    assert client.get("/api/auth/me").json()["name"] == "New Name"
    assert client.patch("/api/auth/me", json={"name": " "}).status_code == 422
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/projects").status_code == 401


def test_concurrent_workspace_edits_never_silently_overwrite(workspace):
    from concurrent.futures import ThreadPoolExecutor

    _, client = workspace
    setup(client)
    pid = client.post("/api/projects").json()["id"]

    def save(quantity):
        return client.put(
            f"/api/projects/{pid}/tools/pallet",
            json={"revision": 0, "settings": {"quantity": quantity}},
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(save, [10, 20]))
    assert sorted(results) == [200, 409]
    assert client.get(f"/api/projects/{pid}").json()["revision"] == 1


def test_tool_settings_reject_invalid_parameters(workspace):
    _, client = workspace
    setup(client)
    pid = client.post("/api/projects").json()["id"]
    for tool, settings in [
        ("configurator", {"length": 0}),
        ("configurator", {"inbound": True}),
        ("pallet", {"alignment": "unknown"}),
        ("pallet", {"quantity": 501}),
        ("pallet", {"p": {"length": 400}}),
        ("pallet", {"units": {"length": "unsafe"}}),
    ]:
        assert (
            client.put(
                f"/api/projects/{pid}/tools/{tool}",
                json={"revision": 0, "settings": settings},
            ).status_code
            == 422
        )
    for revision, alignment in enumerate(
        ["parallel", "rotate", "mirror-x", "mirror-y"]
    ):
        assert (
            client.put(
                f"/api/projects/{pid}/tools/pallet",
                json={"revision": revision, "settings": {"alignment": alignment}},
            ).status_code
            == 200
        )


def test_only_owner_can_delete_workspace_and_associated_data(workspace):
    from sqlmodel import Session, select

    from backend.features.documents.models import Document
    from backend.features.projects.models import Project, ProjectMember

    app, owner = workspace
    setup(owner)
    member = owner.post("/api/users", json=MEMBER).json()
    first = owner.post("/api/projects").json()["id"]
    other = owner.post("/api/projects").json()["id"]
    doc = owner.post(
        f"/api/projects/{first}/documents",
        files={"file": ("first.txt", b"delete with workspace")},
    ).json()["documents"][0]
    other_doc = owner.post(
        f"/api/projects/{other}/documents", files={"file": ("keep.txt", b"keep")}
    ).json()["documents"][0]
    owner.post(f"/api/projects/{first}/members", json={"email": MEMBER["email"]})
    with TestClient(app, headers={"X-Requested-With": "checkpoint"}) as editor:
        assert editor.delete(f"/api/projects/{first}").status_code == 401
        editor.post("/api/auth/login", json=MEMBER)
        assert editor.delete(f"/api/projects/{first}").status_code == 403
        assert (app.state.settings.data_dir / doc["id"]).exists()
        result = owner.delete(f"/api/projects/{first}")
        assert result.status_code == 204 and not result.content
        assert editor.get(f"/api/projects/{first}").status_code == 404
    assert owner.delete(f"/api/projects/{first}").status_code == 404
    assert not (app.state.settings.data_dir / doc["id"]).exists()
    assert (app.state.settings.data_dir / other_doc["id"]).read_bytes() == b"keep"
    assert owner.get(f"/api/projects/{other}").status_code == 200
    with Session(app.state.engine) as session:
        assert session.get(Project, first) is None
        assert session.get(ProjectMember, (first, member["id"])) is None
        assert (
            session.exec(select(Document).where(Document.project_id == first)).all()
            == []
        )


def test_failed_workspace_deletion_preserves_database_and_files(workspace, monkeypatch):
    import pytest
    from sqlmodel import Session

    app, client = workspace
    setup(client)
    pid = client.post("/api/projects").json()["id"]
    doc = client.post(
        f"/api/projects/{pid}/documents",
        files={"file": ("brief.txt", b"keep on failure")},
    ).json()["documents"][0]

    def fail_commit(session):
        raise RuntimeError("Simulated commit failure")

    with monkeypatch.context() as patch:
        patch.setattr(Session, "commit", fail_commit)
        with pytest.raises(RuntimeError, match="Simulated commit failure"):
            client.delete(f"/api/projects/{pid}")
    assert client.get(f"/api/projects/{pid}").status_code == 200
    assert (app.state.settings.data_dir / doc["id"]).read_bytes() == b"keep on failure"
