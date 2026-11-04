from copy import deepcopy

import pytest
from test_auth import setup
from test_auth import workspace as workspace  # noqa: PLC0414

from backend.core.errors import ServiceError
from backend.features.projects.service import validate_tool_settings

P = {
    "length": 400,
    "width": 300,
    "height": 250,
    "weight": 10,
    "palletLength": 1200,
    "palletWidth": 1000,
    "palletHeight": 152,
    "palletWeight": 25,
    "maxHeight": 1800,
    "maxWeight": 1000,
    "layers": 5,
}


def catalogue():
    return {
        "version": 2,
        "activeProductId": "a",
        "products": [
            {
                "id": "a",
                "name": "Totes",
                "sku": "A",
                "settings": {"p": P, "packaging": "tote"},
            },
            {
                "id": "b",
                "name": "Bags",
                "sku": "B",
                "settings": {"p": {**P, "layers": 3}, "packaging": "bag"},
            },
        ],
    }


def test_catalogue_persists_each_configuration(workspace):
    _, client = workspace
    setup(client)
    project = client.post("/api/projects").json()
    saved = client.put(
        f"/api/projects/{project['id']}/tools/pallet",
        json={"revision": project["revision"], "settings": catalogue()},
    )
    assert saved.status_code == 200, saved.text
    assert (
        client.get(f"/api/projects/{project['id']}").json()["tool_settings"]["pallet"]
        == catalogue()
    )


@pytest.mark.parametrize(
    "change",
    [
        "duplicate",
        "missing_active",
        "invalid_packaging",
        "nested",
        "invalid_number",
        "too_many",
    ],
)
def test_catalogue_rejects_bad_or_unbounded_configuration(change):
    c = deepcopy(catalogue())
    if change == "duplicate":
        c["products"][1]["id"] = "a"
    elif change == "missing_active":
        c["activeProductId"] = "missing"
    elif change == "invalid_packaging":
        c["products"][0]["settings"]["packaging"] = "drum"
    elif change == "nested":
        c["products"][0]["settings"] = catalogue()
    elif change == "invalid_number":
        c["products"][0]["settings"]["p"]["height"] = -1
    elif change == "too_many":
        c["products"] *= 11
    with pytest.raises(ServiceError):
        validate_tool_settings("pallet", c)
