import io
import sys
import types

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter

from backend.models import LayoutInput, generate_layout


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("CHECKPOINT_DATA_DIR", str(tmp_path))
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    from backend.app import create_app
    from backend.core.config import Settings

    settings = Settings(
        tmp_path, f"sqlite:///{(tmp_path / 'studio.sqlite').as_posix()}"
    )
    with TestClient(
        create_app(settings), headers={"X-Requested-With": "checkpoint"}
    ) as c:
        assert (
            c.post(
                "/api/auth/setup",
                json={
                    "name": "Test admin",
                    "email": "admin@example.com",
                    "password": "Testing password 123!",
                },
            ).status_code
            == 200
        )
        yield c


def new_project(client):
    r = client.post("/api/projects")
    assert r.status_code == 200
    return r.json()["id"]


def test_sample_is_labelled_unconfirmed_and_persists(client):
    pid = new_project(client)
    data = client.post(f"/api/projects/{pid}/sample").json()
    assert len(data["requirements"]) == 6
    assert all(
        not r["confirmed"] and r["source"] == "Sample brief"
        for r in data["requirements"]
    )
    assert client.get(f"/api/projects/{pid}").json()["brief"] == data["brief"]


@pytest.mark.parametrize(
    "length,width,aisle",
    [(48, 32, 3.2), (9, 3, 1), (300, 200, 10), (16, 10, 1.5), (12, 8, 1)],
)
def test_layout_containment_and_access(length, width, aisle):
    result = generate_layout(
        LayoutInput(
            length=length, width=width, height=9, target=1500, aisle=aisle, levels=4
        )
    )
    assert result["capacity"] == result["rows"] * result["bays"] * 6 * 4
    last_end = 1
    for row in result["placements"]:
        assert row["x"] - last_end >= aisle - 1e-8
        assert row["x"] + row["width"] <= width - 1 + 1e-8
        assert row["z"] >= 4.5
        assert row["z"] + row["length"] <= length - 4.5 + 1e-8
        last_end = row["x"] + row["width"]


def test_layout_capacity_and_height_checks(client):
    p = dict(length=48, width=32, height=9, target=1500, aisle=3.2, levels=4)
    result = client.post("/api/layout", json=p).json()
    assert result["capacity"] == 1680 and result["target_met"]
    result = client.post("/api/layout", json={**p, "height": 4}).json()
    assert not result["target_met"] and "clear height" in result["warnings"][0]
    for bad in [{"length": 0}, {"levels": 2.5}, {"aisle": 0.2}, {"target": -1}]:
        assert client.post("/api/layout", json={**p, **bad}).status_code == 422


def test_upload_validation_and_project_isolation(client):
    pid, other = new_project(client), new_project(client)
    base = f"/api/projects/{pid}/documents"
    assert (
        client.post(base, files={"file": ("plan.pdf", b"not a pdf")}).status_code == 422
    )
    assert (
        client.post(base, files={"file": ("bad.exe", b"not executable")}).status_code
        == 415
    )
    assert client.post(base, files={"file": ("empty.txt", b"")}).status_code == 413
    p = client.post(
        base, files={"file": ("../../brief.txt", b"Warehouse height 9 m")}
    ).json()
    doc = p["documents"][0]
    assert doc["name"] == "brief.txt" and doc["status"] == "ready"
    assert (
        client.delete(f"/api/projects/{other}/documents/{doc['id']}").status_code == 404
    )
    assert client.delete(base + "/" + doc["id"]).status_code == 200
    assert not client.get(f"/api/projects/{pid}").json()["documents"]


def test_cad_is_never_reported_as_parsed(client):
    pid = new_project(client)
    result = client.post(
        f"/api/projects/{pid}/documents", files={"file": ("plan.dwg", b"AC1032 test")}
    ).json()
    assert result["documents"][0]["status"] == "cad_pending"
    assert "not connected" in result["documents"][0]["detail"]


def test_blank_pdf_marked_for_visual_review(client):
    pid = new_project(client)
    writer = PdfWriter()
    writer.add_blank_page(width=400, height=300)
    stream = io.BytesIO()
    writer.write(stream)
    result = client.post(
        f"/api/projects/{pid}/documents",
        files={"file": ("scan.pdf", stream.getvalue())},
    )
    assert result.status_code == 200
    assert result.json()["documents"][0]["status"] == "scan"


def test_ai_missing_key_is_explicit(client):
    pid = new_project(client)
    response = client.post(
        f"/api/projects/{pid}/analyze",
        json={"brief": "Warehouse 48 m", "document_ids": []},
    )
    assert response.status_code == 503


def test_ai_structured_extraction_and_usage_cap(client, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-not-a-real-key")
    monkeypatch.setenv("AI_MONTHLY_REQUEST_LIMIT", "1")
    from backend.models import Extraction

    class Responses:
        def parse(self, **kwargs):
            assert kwargs["store"] is False
            return types.SimpleNamespace(
                output_parsed=Extraction(
                    summary="Brief reviewed",
                    requirements=[
                        dict(
                            key="height",
                            value=9,
                            source="Client brief",
                            evidence="9 m clear",
                            confirmed=True,
                        )
                    ],
                    questions=["Where are the columns?"],
                ),
                usage=types.SimpleNamespace(input_tokens=100, output_tokens=50),
            )

    fake = types.SimpleNamespace(
        OpenAI=lambda **kw: types.SimpleNamespace(responses=Responses())
    )
    monkeypatch.setitem(sys.modules, "openai", fake)
    pid = new_project(client)
    endpoint = f"/api/projects/{pid}/analyze"
    payload = {"brief": "9 m clear height", "document_ids": []}
    result = client.post(endpoint, json=payload)
    assert result.status_code == 200
    assert result.json()["requirements"][0]["confirmed"] is False
    assert client.get("/api/health").json()["input_tokens"] == 100
    assert client.post(endpoint, json=payload).status_code == 429


def test_duplicate_requirements_rejected(client):
    pid = new_project(client)
    r = dict(
        key="height", value=9, source="Manual", page=None, evidence="", confirmed=False
    )
    result = client.put(
        f"/api/projects/{pid}", json=dict(name="Test", brief="", requirements=[r, r])
    )
    assert result.status_code == 422
