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
