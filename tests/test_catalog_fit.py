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


def by_name(client, name):
    products = client.get("/api/catalog?drafts=true").json()["products"]
    found = next(p for p in products if p["name"] == name)
    return client.get(f"/api/catalog/products/{found['slug']}").json()


def values(product):
    return {a["label"]: (a["value"], a["unit"]) for a in product["attributes"]}


def test_the_real_products_are_loaded_once_as_drafts_with_their_figures_pictures_and_sheets(workspace):
    from backend.features.catalog import real_catalog

    _, client = workspace
    setup(client)
    first = client.post("/api/catalog/equipment/starter")
    total = len(real_catalog.PRODUCTS)
    assert first.status_code == 201 and len(first.json()["created"]) == total and first.json()["skipped"] == []
    again = client.post("/api/catalog/equipment/starter").json()
    assert again["created"] == [] and len(again["skipped"]) == total
    catalog = client.get("/api/catalog?drafts=true").json()
    assert all(p["status"] == "draft" and not p["is_template"] for p in catalog["products"])
    families = {c["id"]: c["name"] for c in catalog["categories"]}
    where = {p["name"]: families[p["category_id"]] for p in catalog["products"]}
    assert where["Crown RR 5700 Series Reach Truck"] == "Material Handling Equipment"
    assert where["Seegrid Lift RS1 Autonomous Lift Truck"] == "Automation – Vehicles and Robots"
    assert where["AutoStore Cube Storage: Grid, Bins and Robots"] == "Automated Solutions"
    assert where["Ennat Roller Barrier"] == "Safety Solutions"
    # The figures are the data sheet's (feet, mph, kg) and every product has a picture and at least one data sheet.
    crown = by_name(client, "Crown RR 5700 Series Reach Truck")
    assert values(crown)["Lift height"] == ("33.3", "ft") and values(crown)["Load capacity"] == ("2000", "kg") and values(crown)["Equipment type"][0] == "Reach truck"
    assert crown["eyebrow"] == "Crown" and crown["tags"] == ["Crown"]
    kinds = [m["kind"] for m in crown["media"]]
    assert kinds[0] == "image" and "document" in kinds and crown["cover"]
    assert all(m["link"].startswith("https://") for m in crown["media"] if m["kind"] == "document")
    for product in (by_name(client, p["name"]) for p in catalog["products"]):
        assert product["media"][0]["kind"] == "image" and any(m["kind"] == "document" for m in product["media"]), product["name"]
    # A figure the sheets do not give is not there (no invented aisle width for the reach truck), and no price.
    assert "Min aisle width" not in values(crown) and "Price" not in values(crown)
    # The editor can save a product again (the pictures and the 3D model are valid links).
    rack = by_name(client, "Interlake Mecalux Selective Pallet Racking")
    assert [m["kind"] for m in rack["media"]][:2] == ["image", "model3d"] and rack["media"][1]["link"] == "/examples/pallet-rack.glb"
    body = {k: rack[k] for k in ("name", "kind", "category_id", "eyebrow", "tagline", "overview", "highlights", "patent", "warranty", "tags", "attributes", "models", "media", "use_cases", "related")}
    assert client.put(f"/api/catalog/products/{rack['id']}", json=body).status_code == 200
    # Readers see no draft, and only a manager loads them.
    member(client, ["chat"])
    assert client.get("/api/catalog").json()["products"] == []
    assert client.post("/api/catalog/equipment/starter").status_code == 403


def test_equipment_has_a_type_and_each_storage_system_lists_the_equipment_it_works_with(workspace):
    _, client = workspace
    setup(client)
    client.post("/api/catalog/fit/starter")
    client.post("/api/catalog/equipment/starter")
    kinds = next(s for s in client.get("/api/catalog").json()["specs"] if s["name"] == "Equipment type")["options"]
    assert kinds[:2] == ["Counterbalance forklift", "Reach truck"] and "Picking robot (AMR)" in kinds
    assert values(by_name(client, "Crown TSP 7000 Series Turret Stockpicker"))["Equipment type"][0] == "VNA truck"
    assert values(by_name(client, "Locus Origin Picking Robot"))["Equipment type"][0] == "Picking robot (AMR)"
    assert values(by_name(client, "Raymond 5500 Orderpicker"))["Unit loads handled"][0] == "Pallet, Case / carton"
    # Drive-in racking is worked by counterbalance and reach trucks: a VNA truck is not on its list.
    drive_in = values(by_name(client, "Interlake Mecalux Drive-In / Drive-Through Racking"))["Compatible equipment"][0]
    assert "Reach truck" in drive_in and "VNA truck" not in drive_in
    assert "VNA truck" in values(by_name(client, "Interlake Mecalux Selective Pallet Racking"))["Compatible equipment"][0]
    # The single pieces are the "Unit" load, in the specification and on the templates.
    spec = next(s for s in client.get("/api/catalog").json()["specs"] if s["name"] == "Product type")
    assert "Unit" in spec["options"] and "Each / piece" not in spec["options"]
    assert values(by_name(client, "Bin shelving"))["Product type"][0] == "Unit"


def test_the_catalog_is_seeded_once_with_the_templates_and_the_real_products_all_published(workspace):
    from backend.features.catalog import real_catalog
    from backend.features.catalog.seed import FIRST, MARKER, seed_examples

    app, client = workspace
    setup(client)
    first = seed_examples(app.state.engine, app.state.settings)
    assert len(first) == 23 + len(real_catalog.PRODUCTS) and (app.state.settings.data_dir / MARKER).exists() and (app.state.settings.data_dir / FIRST).exists()
    assert seed_examples(app.state.engine, app.state.settings) == []
    member(client, ["chat"])
    shop = client.get("/api/catalog").json()
    assert len(shop["products"]) == len(first) and all(p["status"] == "published" for p in shop["products"])
    assert len(client.get("/api/catalog/fit/templates").json()) == 23
    # Browse is served: a published product has a cover the page shows as it is (a path of the application).
    assert all(p["cover"].startswith("/examples/") for p in shop["products"] if not p["is_template"])


def test_an_installation_seeded_before_loses_the_invented_examples_and_gets_the_real_products(workspace):
    from backend.features.catalog import examples, real_catalog
    from backend.features.catalog.models import CatalogCategory, CatalogProduct
    from backend.features.catalog.seed import FIRST, MARKER, seed_examples
    from sqlmodel import Session

    app, client = workspace
    setup(client)
    data = app.state.settings.data_dir
    # The first version: the invented machines and rack (tagged "example") and the marker of version 1.
    with Session(app.state.engine) as session:
        family = CatalogCategory(name="Material Handling Equipment", position=0)
        session.add(family)
        session.flush()
        for name, _family, tagline, attributes, *_ in [*examples.EQUIPMENT, examples.STORAGE]:
            session.add(CatalogProduct(slug=name.lower().replace(" ", "-"), name=name, category_id=family.id, tagline=tagline, tags=["example"],
                                       attributes=[{"label": a, "value": v, "unit": u} for a, v, u in attributes], status="published"))
        # A product the client made himself: it must stay.
        session.add(CatalogProduct(slug="my-own", name="My own product", category_id=family.id, tags=["mine"], status="published"))
        session.commit()
    (data / FIRST).write_text("done\n", encoding="utf-8")
    seed_examples(app.state.engine, app.state.settings)
    assert (data / MARKER).exists()
    names = {p["name"] for p in client.get("/api/catalog?drafts=true").json()["products"]}
    assert not any(n.casefold() in {e[0].casefold() for e in [*examples.EQUIPMENT, examples.STORAGE]} for n in names)
    assert "My own product" in names and "Crown RR 5700 Series Reach Truck" in names
    assert len(names) == 1 + len(real_catalog.PRODUCTS) + 0
