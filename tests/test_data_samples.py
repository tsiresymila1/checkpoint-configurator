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
