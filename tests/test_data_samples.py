"""Sample data sets: a real deal's spreadsheets kept on the server, analyzed like Client Data."""

import json

from test_auth import setup
from test_auth import workspace as workspace  # noqa: PLC0414
from test_client_data import scanned

from backend.features.data_analysis import router as analysis_router
from backend.features.data_analysis import samples
from backend.features.data_analysis.planner import Outcome

META = {"number": "D-0550", "name": "GSM Depot - New DC", "account": "GSM Depot"}
SELECTED = ["RFQ/New Data/orders.csv", "not/there.csv", 7]


def install(settings):
    root = samples.root_of(settings)
    sales = root / "D-0550" / "RFQ" / "New Data"
    sales.mkdir(parents=True)
    (sales / "orders.csv").write_text("sku,qty\nA,1\nB,2\n")
    (root / "D-0550" / "notes.pdf").write_bytes(b"%PDF")  # not analyzable: not listed
    (root / "D-0550" / ".hidden.csv").write_text("a\n1\n")  # a working file: not listed
    (root / "D-0550" / "sample.json").write_text(
        json.dumps({**META, "selected": SELECTED})
    )
    other = root / "D-0590"
    other.mkdir()
    (other / "rfq.csv").write_text("item,qty\nX,5\n")
    (root / "empty").mkdir()  # no spreadsheet: not a set
    (root / "a~b").mkdir()
    (root / "a~b" / "x.csv").write_text("a\n1\n")  # an id could not carry this name


def test_sample_sets_are_listed_profiled_and_analyzed_as_their_deal(
    workspace, monkeypatch
):
    app, client = workspace
    setup(client)
    _, base = scanned(client, app)
    project_id = base.split("/")[3]
    url = f"/api/projects/{project_id}/analysis"
    assert client.get(url + "/samples").json() == []  # nothing installed yet
    install(app.state.settings)
    sets = client.get(url + "/samples").json()
    assert [s["id"] for s in sets] == ["D-0550", "D-0590"]
    first = sets[0]
    assert first["label"] == "D-0550 · GSM Depot"
    assert first["deal"] == META
    assert [(f["name"], f["folder"], f["ext"]) for f in first["files"]] == [
        ("orders.csv", "RFQ/New Data", "csv")
    ]
    # The set says which files are preselected; a set without that says nothing.
    assert first["files"][0]["selected"] is True
    assert sets[1]["files"][0]["selected"] is False
    # The second set has no sample.json: it is named after its folder.
    assert sets[1]["deal"] == {"number": "D-0590"} and sets[1]["label"] == "D-0590"
    file_id = first["files"][0]["id"]
    profile = client.get(f"{url}/files/{file_id}/profile").json()
    assert profile["file"] == "orders.csv" and profile["tables"][0]["rows"] == 2
    # Only an id from the listing reaches a file: never a path.
    for bad in ("sample~D-0550~0000000000", "sample~..~x", "sample~D-0550~../../x"):
        assert client.get(f"{url}/files/{bad}/profile").status_code == 404
    seen = {}

    async def fake(model, dataset, prompt, deal=None, **_):
        seen.update(prompt=prompt, deal=deal, tables=list(dataset.tables))
        return Outcome({"title": "T"}, {"queries": 1}, [])

    monkeypatch.setenv("ANALYSIS_AI_ENABLED", "true")
    monkeypatch.setattr(analysis_router, "analyze", fake)
    monkeypatch.setattr(
        analysis_router,
        "model_for",
        lambda *_: (object(), {}, "Test model"),
    )
    done = client.post(
        url + "/run", json={"prompt": "Total quantity", "file_ids": [file_id]}
    )
    assert done.status_code == 200, done.text
    assert done.json()["files"] == ["orders.csv"]
    assert seen["deal"] == META and seen["prompt"] == "Total quantity"
    # Sample files and the project's files are never analyzed together.
    mixed = client.post(
        url + "/run", json={"prompt": "Total quantity", "file_ids": [file_id, "f1"]}
    )
    assert mixed.status_code == 422


def test_a_finished_analysis_is_answered_from_the_cache_until_it_is_refreshed(
    workspace, monkeypatch
):
    app, client = workspace
    setup(client)
    _, base = scanned(client, app)
    project_id = base.split("/")[3]
    url = f"/api/projects/{project_id}/analysis"
    install(app.state.settings)
    sets = client.get(url + "/samples").json()
    first, second = sets[0]["files"][0]["id"], sets[1]["files"][0]["id"]
    calls = []

    async def fake(model, dataset, prompt, deal=None, **_):
        calls.append(prompt)
        return Outcome({"title": f"Run {len(calls)}"}, {"queries": 2}, [])

    monkeypatch.setenv("ANALYSIS_AI_ENABLED", "true")
    monkeypatch.setattr(analysis_router, "analyze", fake)
    monkeypatch.setattr(
        analysis_router, "model_for", lambda *_: (object(), {}, "Test model")
    )

    def run(prompt="Total quantity", files=None, **extra):
        body = {"prompt": prompt, "file_ids": files or [first], **extra}
        done = client.post(url + "/run", json=body)
        assert done.status_code == 200, done.text
        return done.json()

    one = run()
    assert one["cached"] is False and one["report"]["title"] == "Run 1"
    assert one["file_ids"] == [first] and one["created_at"] and one["id"]
    # The same request on the same files costs nothing: nothing is run again.
    again = run("  Total   quantity ")
    assert again["cached"] is True and again["id"] == one["id"]
    assert again["report"]["title"] == "Run 1" and len(calls) == 1
    # Refresh runs it again and replaces the saved one.
    fresh = run(refresh=True)
    assert fresh["cached"] is False and fresh["report"]["title"] == "Run 2"
    assert run()["report"]["title"] == "Run 2" and len(calls) == 2
    # Another request, other files, or changed files are other runs.
    assert run("Average quantity")["cached"] is False
    assert run(files=[second])["cached"] is False
    assert len(calls) == 4
    path = samples.root_of(app.state.settings) / "D-0550" / "RFQ" / "New Data"
    (path / "orders.csv").write_text("sku,qty\nA,1\nB,2\nC,3\n")
    assert run()["cached"] is False and len(calls) == 5
    # The latest runs come back, newest first, for the page to show again.
    runs = client.get(url + "/runs").json()
    assert [r["prompt"] for r in runs] == [
        "Total quantity",
        "Total quantity",
        "Average quantity",
        "Total quantity",
    ]
    assert all(r["cached"] and r["report"] for r in runs) and len(runs) == 4
    assert client.get(url + "/runs?limit=1").json()[0]["prompt"] == "Total quantity"
