"""The rules that say when a template of the catalog suits an operation (the guided search of the Solution Browser)."""

import re
from pathlib import Path

import pytest
from test_auth import setup
from test_auth import workspace as workspace  # noqa: PLC0414
from test_catalog import PRODUCT, member

from backend.features.catalog import fit

ROOT = Path(__file__).resolve().parent.parent


def rule_fields(cond):
    if "all" in cond or "any" in cond:
        for part in cond.get("all") or cond["any"]:
            yield from rule_fields(part)
    elif "not" in cond:
        yield from rule_fields(cond["not"])
    else:
        yield cond["field"]
        if "other" in cond:
            yield cond["other"]


def test_the_names_a_rule_may_use_are_those_of_the_questions_of_the_guided_search():
    text = (ROOT / "src/features/catalog/fit/criteria.ts").read_text(encoding="utf-8")
    questions = re.findall(r'\bid: "(\w+)"', text)
    derived = re.findall(r'"(\w+)"', re.search(r"DERIVED = \[(.*?)\]", text, re.S).group(1))
    assert sorted(fit.FIELDS) == sorted(questions + derived)


def test_the_technologies_of_the_client_file_are_valid_templates():
    items = fit.starter()
    assert len(items) == 23
    assert {i["layer"] for i in items} == {"pallet", "case", "each"}
    for item in items:
        stored = fit.starter_fit(item)
        assert stored["layer"] == item["layer"] and stored["rules"] and stored["rate"] > 0
        assert ("density" in stored) == (item["layer"] == "pallet")
        for rule in stored["gates"] + stored["rules"]:
            assert set(rule_fields(rule["when"])) <= set(fit.FIELDS)


@pytest.mark.parametrize(
    "bad",
    [
        {"field": "nothing", "op": ">", "value": 1},  # not a question
        {"field": "H", "op": "~", "value": 1},  # not an operator
        {"field": "H", "op": ">"},  # nothing to compare with
        {"field": "H", "op": ">", "value": [1]},
        {"field": "H", "op": ">", "other": "zzz"},
        {"field": "H", "op": ">", "other": "floor", "times": 0},
        {"all": []},
        {"not": {"any": "x"}},
        {"all": [{"field": "H"}], "any": [{"field": "H"}]},
        "H > 3",
        {"field": "H", "extra": 1},
    ],
)
def test_a_bad_condition_is_refused_with_a_reason(bad):
    with pytest.raises(ValueError):
        fit.check_condition(bad, [0])


def test_a_condition_that_is_too_deep_or_too_long_is_refused():
    deep = {"field": "H"}
    for _ in range(fit.MAX_DEPTH + 2):
        deep = {"not": deep}
    with pytest.raises(ValueError):
        fit.check_condition(deep, [0])
    with pytest.raises(ValueError):
        fit.check_condition({"all": [{"field": "H"}] * 12 + [{"any": [{"field": "H"}] * 12}]}, [0])
    ok = {"any": [{"field": "ind", "op": "==", "value": "3pl"}, {"all": [{"field": "H", "op": ">=", "value": 8}]}]}
    assert fit.check_condition(ok, [0]) == ok


def template(**over):
    return {
        "layer": "pallet",
        "level": 1,
        "rate": 25,
        "resource": "turret trucks",
        "density": 0.37,
        "max_height": 15,
        "gates": [{"when": {"field": "H", "op": "<", "value": 8}, "label": "Clear height < 8 m", "why": "too low"}],
        "rules": [{"when": {"field": "floor"}, "points": 15, "label": "Floor limited", "why": "narrow aisles"}],
        **over,
    }


def test_a_template_keeps_its_rules_and_only_templates_are_read_by_the_guided_search(workspace):
    _, client = workspace
    setup(client)
    saved = client.post("/api/catalog/products", json={**PRODUCT, "name": "VNA racking", "status": "published", "fit": template()})
    assert saved.status_code == 201
    saved = saved.json()
    assert saved["fit"]["layer"] == "pallet" and saved["fit"]["rules"][0]["points"] == 15
    assert saved["is_template"] is True
    plain = client.post("/api/catalog/products", json={**PRODUCT, "name": "Bollard", "status": "published"}).json()
    assert plain["fit"] == {} and plain["is_template"] is False
    # A layer other than pallet has no density or storage height.
    other = client.post(
        "/api/catalog/products",
        json={**PRODUCT, "name": "Carton flow", "status": "draft", "fit": template(layer="case", density=0.5, max_height=9)},
    ).json()
    assert "density" not in other["fit"] and "max_height" not in other["fit"]

    listed = client.get("/api/catalog/fit/templates?drafts=true").json()
    assert sorted(t["name"] for t in listed) == ["Carton flow", "VNA racking"]
    assert [t["name"] for t in client.get("/api/catalog/fit/templates").json()] == ["VNA racking"]
    # A reader sees the published templates only, even when asking for drafts.
    member(client, ["chat"])
    assert [t["name"] for t in client.get("/api/catalog/fit/templates?drafts=true").json()] == ["VNA racking"]
    assert client.get("/api/catalog/products/vna-racking").json()["fit"]["rules"][0]["label"] == "Floor limited"


def test_a_template_with_a_bad_rule_is_refused(workspace):
    _, client = workspace
    setup(client)
    for bad in (
        template(rules=[{"when": {"field": "wrong", "op": ">", "value": 1}, "points": 5, "label": "x"}]),
        template(rules=[{"when": {"field": "H"}, "points": 500, "label": "x"}]),
        template(rules=[{"when": {"field": "H"}, "points": 5, "label": " "}]),
        template(level=3),
        template(layer="roof"),
        template(rate=-1),
        template(gates=[{"when": {"field": "H"}, "label": str(i)} for i in range(21)]),
    ):
        assert client.post("/api/catalog/products", json={**PRODUCT, "name": "Bad", "fit": bad}).status_code == 422
    assert client.get("/api/catalog/fit/templates?drafts=true").json() == []


def test_the_starter_templates_are_loaded_once_as_drafts_in_the_storage_and_automated_families(workspace):
    _, client = workspace
    setup(client)
    first = client.post("/api/catalog/fit/starter")
    assert first.status_code == 201 and len(first.json()["created"]) == 23 and first.json()["skipped"] == []
    again = client.post("/api/catalog/fit/starter").json()
    assert again["created"] == [] and len(again["skipped"]) == 23
    catalog = client.get("/api/catalog?drafts=true").json()
    counts = {c["name"]: c["count"] for c in catalog["categories"]}
    # The manual and mechanised technologies are "Storage Systems", the fully automated ones "Automated Solutions".
    assert counts["Storage Systems"] == 16 and counts["Automated Solutions"] == 7
    assert sum(1 for p in catalog["products"] if p["eyebrow"] == "Pallet storage") == 10
    assert len(catalog["products"]) == 23 and all(p["status"] == "draft" and p["is_template"] for p in catalog["products"])
    templates = client.get("/api/catalog/fit/templates?drafts=true").json()
    assert len(templates) == 23
    selective = next(t for t in templates if t["name"] == "Selective pallet racking")
    assert selective["fit"]["layer"] == "pallet" and selective["fit"]["density"] == 0.26 and selective["eyebrow"] == "Pallet storage"
    # What the qualifier says becomes specifications the shop filters on.
    attributes = lambda name: {a["label"]: (a["value"], a["unit"]) for a in client.get(f"/api/catalog/products/{name}").json()["attributes"]}
    assert attributes("selective-pallet-racking") == {"Product type": ("Pallet", ""), "Automation level": ("Manual", ""), "Max storage height": ("36", "ft"), "Aisle width": ("11.2", "ft"), "Load capacity": ("1000", "kg"), "Compatible equipment": ("Reach truck, Counterbalance forklift, Order picker, Pallet stacker, Autonomous forklift", "")}
    assert attributes("four-way-pallet-shuttle-as-rs") == {"Product type": ("Pallet", ""), "Automation level": ("Automated", ""), "Max storage height": ("98", "ft")}
    assert attributes("static-shelving-long-span") == {"Product type": ("Case / carton", ""), "Automation level": ("Manual", "")}
    # They are drafts: a reader sees nothing of them, and only a manager loads them.
    member(client, ["chat"])
    assert client.get("/api/catalog/fit/templates").json() == []
    assert client.post("/api/catalog/fit/starter").status_code == 403


def test_the_example_equipment_is_loaded_once_as_drafts_and_fits_the_starter_racking(workspace):
    _, client = workspace
    setup(client)
    first = client.post("/api/catalog/equipment/starter")
    assert first.status_code == 201 and len(first.json()["created"]) == 7 and first.json()["skipped"] == []
    again = client.post("/api/catalog/equipment/starter").json()
    assert again["created"] == [] and len(again["skipped"]) == 7
    catalog = client.get("/api/catalog?drafts=true").json()
    families = {c["id"]: c["name"] for c in catalog["categories"]}
    machines = {p["name"]: families[p["category_id"]] for p in catalog["products"]}
    assert machines["Reach truck"] == "Material Handling Equipment" and machines["Autonomous forklift (AGV)"] == "Automation – Vehicles and Robots"
    assert all(p["status"] == "draft" and not p["is_template"] for p in catalog["products"])
    reach = client.get("/api/catalog/products/reach-truck").json()
    assert {a["label"]: (a["value"], a["unit"]) for a in reach["attributes"]}["Min aisle width"] == ("9.2", "ft")
    # The example storage system has its figures and a 3D model that ships with the application.
    rack = client.get("/api/catalog/products/selective-pallet-rack-example").json()
    assert rack["media"][0]["kind"] == "model3d" and rack["media"][0]["link"] == "/examples/pallet-rack.glb"
    assert {a["label"]: a["value"] for a in rack["attributes"]}["Max storage height"] == "20"
    # The editor can save it again (the example model is a valid link).
    body = {k: rack[k] for k in ("name", "kind", "category_id", "eyebrow", "tagline", "overview", "highlights", "patent", "warranty", "tags", "attributes", "models", "media", "use_cases", "related")}
    assert client.put(f"/api/catalog/products/{rack['id']}", json=body).status_code == 200
    # The racking templates carry the aisle and the load a truck is compared with.
    client.post("/api/catalog/fit/starter")
    selective = client.get("/api/catalog/products/selective-pallet-racking").json()
    assert {a["label"]: (a["value"], a["unit"]) for a in selective["attributes"]}["Aisle width"] == ("11.2", "ft")
    # Readers see no draft, and only a manager loads the examples.
    member(client, ["chat"])
    assert client.get("/api/catalog").json()["products"] == []
    assert client.post("/api/catalog/equipment/starter").status_code == 403


def test_templates_loaded_before_the_specifications_get_them_without_losing_what_a_manager_typed(workspace):
    _, client = workspace
    setup(client)
    client.post("/api/catalog/fit/starter")
    drafts = client.get("/api/catalog?drafts=true").json()["products"]
    selective = next(p for p in drafts if p["name"] == "Selective pallet racking")
    full = client.get("/api/catalog/products/selective-pallet-racking").json()
    body = {k: full[k] for k in ("name", "kind", "category_id", "eyebrow", "tagline", "overview", "highlights", "patent", "warranty", "tags", "models", "media", "use_cases", "related", "fit")}
    # An older load: no specifications.
    assert client.put(f"/api/catalog/products/{selective['id']}", json={**body, "attributes": []}).status_code == 200
    client.post("/api/catalog/fit/starter")
    labels = [a["label"] for a in client.get("/api/catalog/products/selective-pallet-racking").json()["attributes"]]
    assert "Aisle width" in labels and "Product type" in labels
    # A manager's own value is kept.
    typed = [{"label": "Aisle width", "value": "10", "unit": "ft"}]
    assert client.put(f"/api/catalog/products/{selective['id']}", json={**body, "attributes": typed}).status_code == 200
    client.post("/api/catalog/fit/starter")
    assert client.get("/api/catalog/products/selective-pallet-racking").json()["attributes"] == typed


def test_a_template_in_a_layer_category_of_the_first_load_moves_to_the_clients_families(workspace):
    _, client = workspace
    setup(client)
    client.post("/api/catalog/fit/starter")
    old = client.post("/api/catalog/categories", json={"name": "Pallet storage"}).json()
    full = client.get("/api/catalog/products/selective-pallet-racking").json()
    body = {k: full[k] for k in ("name", "kind", "eyebrow", "tagline", "overview", "highlights", "patent", "warranty", "tags", "attributes", "models", "media", "use_cases", "related", "fit")}
    assert client.put(f"/api/catalog/products/{full['id']}", json={**body, "category_id": old["id"]}).status_code == 200
    client.post("/api/catalog/fit/starter")
    moved = client.get("/api/catalog/products/selective-pallet-racking").json()
    families = {c["id"]: c["name"] for c in client.get("/api/catalog").json()["categories"]}
    assert families[moved["category_id"]] == "Storage Systems"


def test_the_example_catalog_is_added_and_published_once_per_installation(workspace):
    from backend.features.catalog.seed import MARKER, seed_examples

    app, client = workspace
    setup(client)
    first = seed_examples(app.state.engine, app.state.settings)
    assert len(first) == 30 and (app.state.settings.data_dir / MARKER).exists()
    assert seed_examples(app.state.engine, app.state.settings) == []
    # A reader sees them (published): the templates with their rules, the rack with its machines.
    member(client, ["chat"])
    shop = client.get("/api/catalog").json()
    assert len(shop["products"]) == 30 and all(p["status"] == "published" for p in shop["products"])
    assert len(client.get("/api/catalog/fit/templates").json()) == 23
    assert client.get("/api/catalog/products/selective-pallet-rack-example").status_code == 200


def test_an_installation_seeded_before_only_gets_the_new_rack_model(workspace):
    from backend.features.catalog.seed import FIRST, MARKER, seed_examples

    app, client = workspace
    setup(client)
    data = app.state.settings.data_dir
    # Seeded by the first version: the marker of version 1, the rack with the STL, a manager deleted one example.
    seed_examples(app.state.engine, app.state.settings)
    (data / MARKER).unlink()
    rack = client.get("/api/catalog/products/selective-pallet-rack-example").json()
    body = {k: rack[k] for k in ("name", "kind", "category_id", "eyebrow", "tagline", "overview", "highlights", "patent", "warranty", "tags", "attributes", "models", "use_cases", "related")}
    old = [{"kind": "model3d", "title": "3D model (STL)", "link": "/examples/pallet-rack.stl"}]
    assert client.put(f"/api/catalog/products/{rack['id']}", json={**body, "media": old}).status_code == 200
    gone = client.get("/api/catalog/products/reach-truck").json()
    assert client.delete(f"/api/catalog/products/{gone['id']}").status_code == 204
    assert (data / FIRST).exists()
    assert seed_examples(app.state.engine, app.state.settings) == []  # nothing added again
    assert client.get("/api/catalog/products/selective-pallet-rack-example").json()["media"][0]["link"] == "/examples/pallet-rack.glb"
    assert client.get("/api/catalog/products/reach-truck").status_code == 404


def test_equipment_has_a_type_and_each_storage_system_lists_the_equipment_it_works_with(workspace):
    _, client = workspace
    setup(client)
    client.post("/api/catalog/fit/starter")
    client.post("/api/catalog/equipment/starter")
    labels = lambda slug: {a["label"]: a["value"] for a in client.get(f"/api/catalog/products/{slug}").json()["attributes"]}
    assert labels("reach-truck")["Equipment type"] == "Reach truck" and labels("reach-truck")["Unit loads handled"] == "Pallet"
    assert labels("order-picker")["Unit loads handled"] == "Pallet, Case / carton, Tote / bin"
    # Drive-in racking is worked by counterbalance and reach trucks: a VNA truck is not on its list.
    drive_in = labels("drive-in-drive-through-racking")["Compatible equipment"]
    assert "Reach truck" in drive_in and "VNA truck" not in drive_in
    assert labels("vna-racking-very-narrow-aisle")["Compatible equipment"].startswith("VNA truck")
    # The single pieces are the "Unit" load, in the specification and on the templates.
    kind = next(s for s in client.get("/api/catalog").json()["specs"] if s["name"] == "Product type")
    assert "Unit" in kind["options"] and "Each / piece" not in kind["options"]
    assert labels("bin-shelving")["Product type"] == "Unit"
    names = {s["name"] for s in client.get("/api/catalog").json()["specs"]}
    assert {"Equipment type", "Compatible equipment", "Unit loads handled", "Travel speed"} <= names


def test_an_installation_seeded_before_gets_the_equipment_types_and_lists_without_losing_values(workspace):
    from backend.features.catalog.seed import FIRST, MARKER, seed_examples

    app, client = workspace
    setup(client)
    data = app.state.settings.data_dir
    seed_examples(app.state.engine, app.state.settings)
    (data / MARKER).unlink()
    reach = client.get("/api/catalog/products/reach-truck").json()
    body = {k: reach[k] for k in ("name", "kind", "category_id", "eyebrow", "tagline", "overview", "highlights", "patent", "warranty", "tags", "models", "media", "use_cases", "related")}
    # How it was before: no type, no loads, a lift height a manager changed.
    old = [{"label": "Lift height", "value": "11", "unit": "m"}, {"label": "Price", "value": "50000", "unit": "CAD"}]
    assert client.put(f"/api/catalog/products/{reach['id']}", json={**body, "attributes": old}).status_code == 200
    assert (data / FIRST).exists() and seed_examples(app.state.engine, app.state.settings) == []
    got = {a["label"]: a["value"] for a in client.get("/api/catalog/products/reach-truck").json()["attributes"]}
    assert got["Equipment type"] == "Reach truck" and got["Travel speed"] == "6.8"
    assert got["Lift height"] == "11" and got["Price"] == "50000"


def test_the_migration_converts_metre_heights_and_kmh_speeds_to_feet_and_mph_and_leaves_the_rest():
    import importlib.util
    from pathlib import Path

    path = Path(__file__).resolve().parents[1] / "backend" / "migrations" / "versions" / "0021_catalog_feet_inches.py"
    spec = importlib.util.spec_from_file_location("feet_migration", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    convert = module.convert
    assert convert({"label": "Lift height", "value": "12", "unit": "m"}) == {"label": "Lift height", "value": "39.4", "unit": "ft"}
    assert convert({"label": "aisle width", "value": "3.4", "unit": "m"}) == {"label": "aisle width", "value": "11.2", "unit": "ft"}
    assert convert({"label": "Travel speed", "value": "18", "unit": "km/h"}) == {"label": "Travel speed", "value": "11.2", "unit": "mph"}
    # Already in feet, in inches, a text, another specification: untouched.
    for same in (
        {"label": "Lift height", "value": "39", "unit": "ft"},
        {"label": "Lift height", "value": "400", "unit": "in"},
        {"label": "Lift height", "value": "high", "unit": "m"},
        {"label": "Weight", "value": "5", "unit": "m"},
        "not a dict",
    ):
        assert convert(same) == same
