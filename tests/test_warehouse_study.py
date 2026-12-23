from copy import deepcopy

import pytest
from fastapi.testclient import TestClient
from test_auth import MEMBER, setup
from test_auth import workspace as workspace  # noqa: PLC0414 - register the shared pytest fixture

from backend.core.errors import ServiceError
from backend.features.projects.service import validate_tool_settings


def study():
    return {
        "version": 1,
        "building": {
            "length": 500,
            "width": 400,
            "height": 22,
            "spacingX": 20,
            "spacingY": 20,
            "columnWidth": 0.5,
            "columnDepth": 0.5,
            "columnGap": 1,
            "front": 8,
            "back": 8,
            "left": 6,
            "right": 6,
        },
        "products": [
            {
                "id": "p",
                "name": "A",
                "width": 40,
                "length": 48,
                "height": 60,
                "demand": 1200,
                "levels": 3,
                "mode": "auto",
                "pallet": "CHEP GMA",
                "palletWidth": 40,
                "palletLength": 48,
            }
        ],
        "shifts": [
            {
                "id": "s",
                "name": "Morning",
                "inbound": 100,
                "outbound": 150,
                "hours": 8,
                "operators": 4,
            }
        ],
        "days": 5.5,
        "truckCapacity": 26,
        "truck": "single",
        "system": "Single Selective",
    }


def budget():
    return {
        "positionRates": {
            k: 120
            for k in [
                "Single Selective",
                "Double Deep",
                "Push Back",
                "Drive In",
                "Pallet Flow",
                "2 Way Shuttle",
                "4 Way Shuttle",
            ]
        },
        "truckRates": {k: 62500 for k in ["counter", "single", "double", "vna"]},
        "fleet": None,
        "buildingRate": 0,
        "installation": 12,
        "freight": 5,
        "contingency": 8,
        "effectiveDate": "2026-11-02",
    }


def test_input_combinations_are_validated():
    validate_tool_settings("warehouse", study())
    validate_tool_settings("warehouse_budget", budget())
    for section, key, value in [
        ("building", "length", 0),
        ("building", "spacingX", 501),
        ("building", "height", True),
        ("building", "front", float("nan")),
    ]:
        s = study()
        s[section][key] = value
        with pytest.raises(ServiceError):
            validate_tool_settings("warehouse", s)
    for mutate in [
        lambda s: s["shifts"].extend([{**s["shifts"][0], "id": "s2", "hours": 20}]),
        lambda s: s["products"].append(deepcopy(s["products"][0])),
        lambda s: s.update(budget=budget()),
    ]:
        s = study()
        mutate(s)
        with pytest.raises(ServiceError):
            validate_tool_settings("warehouse", s)


def test_levels_may_be_automatic_but_not_negative_or_absurd():
    # 0 is the automatic mode: the product takes the levels the clear height allows.
    for levels in (0, 1, 40):
        s = study()
        s["products"][0]["levels"] = levels
        validate_tool_settings("warehouse", s)
    for levels in (-1, 41, 2.5, True):
        s = study()
        s["products"][0]["levels"] = levels
        with pytest.raises(ServiceError):
            validate_tool_settings("warehouse", s)


def test_all_storage_concepts_persist_without_changing_the_input_schema(workspace):
    _, client = workspace
    setup(client)
    pid = client.post("/api/projects").json()["id"]
    for revision, system in enumerate(
        [
            "Single Selective",
            "Double Deep",
            "Push Back",
            "Drive In",
            "Pallet Flow",
            "2 Way Shuttle",
            "4 Way Shuttle",
        ]
    ):
        settings = study()
        settings["system"] = system
        response = client.put(
            f"/api/projects/{pid}/tools/warehouse",
            json={"revision": revision, "settings": settings},
        )
        assert response.status_code == 200, response.text
        assert (
            client.get(f"/api/projects/{pid}").json()["tool_settings"]["warehouse"][
                "system"
            ]
            == system
        )


def test_workspace_isolation_budget_access_and_conflicts(workspace):
    app, owner = workspace
    setup(owner)
    owner.post("/api/users", json={**MEMBER, "tools": ["configurator"]})
    p = owner.post("/api/projects").json()
    other = owner.post("/api/projects").json()
    pid = p["id"]
    for rev, tool, settings in [
        (0, "warehouse", study()),
        (1, "warehouse_budget", budget()),
    ]:
        response = owner.put(
            f"/api/projects/{pid}/tools/{tool}",
            json={"revision": rev, "settings": settings},
        )
        assert response.status_code == 200, response.text
    assert (
        "warehouse_budget" in owner.get(f"/api/projects/{pid}").json()["tool_settings"]
    )
    assert owner.get(f"/api/projects/{other['id']}").json()["tool_settings"] == {}
    with TestClient(app, headers={"X-Requested-With": "checkpoint"}) as member:
        assert member.post("/api/auth/login", json=MEMBER).status_code == 200
        assert member.get(f"/api/projects/{pid}").status_code == 404
        owner.post(f"/api/projects/{pid}/members", json={"email": MEMBER["email"]})
        for response in [
            member.get(f"/api/projects/{pid}"),
            member.get("/api/projects"),
        ]:
            assert "warehouse_budget" not in response.text
            assert "62500" not in response.text
        assert (
            member.put(
                f"/api/projects/{pid}/tools/warehouse_budget",
                json={"revision": 2, "settings": budget()},
            ).status_code
            == 403
        )
        changed = study()
        changed["days"] = 6
        response = member.put(
            f"/api/projects/{pid}/tools/warehouse",
            json={"revision": 2, "settings": changed},
        )
        assert response.status_code == 200, response.text
        assert "warehouse_budget" not in response.text
        assert (
            owner.get(f"/api/projects/{pid}").json()["tool_settings"][
                "warehouse_budget"
            ]
            == budget()
        )
        assert (
            owner.put(
                f"/api/projects/{pid}/tools/warehouse",
                json={"revision": 2, "settings": study()},
            ).status_code
            == 409
        )


def test_linked_rack_weight_and_part_prices_are_kept():
    value = study()
    value["products"][0]["weight"] = 1555
    value["products"][0]["rack"] = {
        "configId": "c1",
        "name": "Aisle A",
        "pallets": 2,
        "beam": 96,
        "post": 3.25,
        "depth": 42,
        "flue": 6,
        "heights": [72, 144],
        "floor": True,
    }
    validate_tool_settings("warehouse", value)
    priced = budget()
    priced["partPrices"] = {"Beams | 96 in": 40.5}
    validate_tool_settings("warehouse_budget", priced)
    priced["partPrices"] = {"Beams | 96 in": -1}
    with pytest.raises(ServiceError):
        validate_tool_settings("warehouse_budget", priced)


def test_budget_lines_and_range_are_kept_and_bounded():
    priced = budget()
    priced["extras"] = {"guards": 120, "engineering": 15000}
    priced["rangeLow"] = 10
    priced["rangeHigh"] = 30
    validate_tool_settings("warehouse_budget", priced)
    priced["extras"] = {"guards": -1}
    with pytest.raises(ServiceError):
        validate_tool_settings("warehouse_budget", priced)


def test_budget_lines_added_by_the_person_are_kept_and_bounded():
    priced = budget()
    priced["custom"] = [
        {"id": "a", "label": "Mezzanine", "unit": "sqft", "qty": 1200, "rate": 18.5},
        {"id": "b", "label": "Dock levellers", "unit": "doors", "qty": 4, "rate": 9500},
    ]
    validate_tool_settings("warehouse_budget", priced)
    for bad in [
        {"id": "a", "label": "", "unit": "x", "qty": 1, "rate": 1},
        {"id": "a", "label": "Dup", "unit": "x", "qty": 1, "rate": 1},
        {"id": "c", "label": "Negative", "unit": "x", "qty": -1, "rate": 1},
        {"id": "c", "label": "Dear", "unit": "x", "qty": 1, "rate": 1e9},
        {"id": "c", "label": "Extra", "unit": "x", "qty": 1, "rate": 1, "note": "no"},
    ]:
        with pytest.raises(ServiceError):
            validate_tool_settings("warehouse_budget", {**priced, "custom": [priced["custom"][0], bad]})
    with pytest.raises(ServiceError):
        validate_tool_settings("warehouse_budget", {**priced, "custom": [{**priced["custom"][0], "id": str(i)} for i in range(51)]})


def test_study_keeps_the_rows_and_tunnels_placed_by_hand():
    value = study()
    value["rowsKey"] = "[]"
    value["rows"] = [
        {
            "id": "r",
            "name": "Aisle A",
            "productId": "p",
            "x": 6,
            "z0": 8,
            "z1": 80,
            "gaps": [{"z0": 20, "z1": 29, "trim": True}],
            "frames": [{"z": 8, "clear": 5}],
            "guards": True,
            "turned": True,
            "edits": [{"z": 10, "levels": 3, "floor": False, "shelves": {"1": {"deck": "mesh", "at": 6, "cells": {"0": "p"}}}}],
        }
    ]
    value["tunnels"] = [{"id": "t", "x": 6, "z": 40, "length": 20, "width": 9, "dir": "x", "clear": 14}]
    validate_tool_settings("warehouse", value)

    value["rows"][0]["unknown"] = 1
    with pytest.raises(ServiceError):
        validate_tool_settings("warehouse", value)
