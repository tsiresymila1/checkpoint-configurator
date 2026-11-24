"""Creates example products in the catalog of the Solution Browser, to preview the shop.

Run it where the app runs, from the folder of the app (it uses the app's own settings and database):

    docker exec -i -w /app <container> python - < scripts/seed_catalog_demo.py

It is safe to run again: a category or a product that exists (same name) is left alone. The examples carry the tag
"example": filter on it in the shop, or delete them in the Catalog tab. Their photos are WorkDrive images of the
"Photos - Raw footage" folder, shown once the server has read them from WorkDrive (a few seconds each).
"""

from sqlmodel import Session, select

from backend.core.config import Settings
from backend.core.database import build_engine, initialize
from backend.features.catalog.models import CatalogCategory, CatalogProduct
from backend.features.catalog.router import build_fields, unique_slug
from backend.features.catalog.schemas import ProductIn

WD = "https://workdrive.zoho.com/file/"
PHOTOS = [
    "tv77le4bb061141ee472b81ebabb848abd60b",
    "tv77l5851c356ad0c4a74a0af18fd87e4679b",
    "tv77l2f362e77965e43bda7f2bb816ab48c30",
    "tv77l2f82ab50e1e14e448e5342d6ebe8d78b",
    "tv77lab2f245216f44deca08c468d7aee5093",
    "tv77l3ab22d16cd77426692cabe8be6acc61c",
]
NOTE = "Example product to preview the Solution Browser: replace it with the real one."
CATEGORIES = ["Racking Systems", "Rack Safety", "Shelving & Mezzanines", "Services"]


def spec(label, value, unit=""):
    return {"label": label, "value": value, "unit": unit}


def photos(*at):
    return [{"kind": "image", "title": f"Photo {n + 1}", "link": WD + PHOTOS[i]} for n, i in enumerate(at)]


PRODUCTS = [
    {
        "name": "Selective Pallet Racking", "category": "Racking Systems", "eyebrow": "Pallet storage",
        "tagline": "Direct access to every pallet: the standard of most warehouses.",
        "overview": "Every pallet is reachable without moving another one, which suits a wide range of products and forklifts.\n"
        "Beams adjust in height, so the racking follows the pallets you store.\n" + NOTE,
        "highlights": ["Direct access to every pallet position", "Beams adjustable in height", "Suits counterbalance and reach trucks"],
        "tags": ["pallet", "steel", "example"], "warranty": "10-year structural warranty",
        "attributes": [spec("Beam capacity", "4,800", "lb"), spec("Upright height", "20", "ft"), spec("Material", "Steel"),
                       spec("Finish", "Powder-coated"), spec("Configuration", "Single-deep")],
        "models": [{"name": "3 levels", "summary": "Three pallet levels per bay"}, {"name": "4 levels", "summary": "Four pallet levels per bay"},
                   {"name": "5 levels", "summary": "Five pallet levels per bay"}],
        "media": photos(1, 2, 4) + [{"kind": "video", "title": "Warehouse walk-through", "link": "https://www.youtube.com/watch?v=aqz-KE-bpKQ"}],
        "related": ["Rack Protector", "Rack Safety Inspection"],
    },
    {
        "name": "Drive-In Racking", "category": "Racking Systems", "eyebrow": "High-density storage",
        "tagline": "Pallets stored deep, in lanes the forklift drives into.",
        "overview": "Gains floor space by removing the aisles between racks: a good fit for many pallets of the same product.\n" + NOTE,
        "highlights": ["Up to 75% more pallets on the same floor", "Last in, first out"],
        "tags": ["pallet", "high-density", "steel", "example"],
        "attributes": [spec("Beam capacity", "3,600", "lb"), spec("Upright height", "24", "ft"), spec("Material", "Steel"),
                       spec("Finish", "Galvanized"), spec("Configuration", "Multi-deep")],
        "media": photos(2, 4), "related": ["Selective Pallet Racking", "Rack Protector"],
    },
    {
        "name": "Pallet Flow Racking", "category": "Racking Systems", "eyebrow": "High-density storage",
        "tagline": "Pallets roll on their own from the loading side to the picking side.",
        "overview": "Gravity rollers move the pallets forward: first in, first out, with a single face to pick from.\n" + NOTE,
        "highlights": ["First in, first out", "Loading and picking aisles kept apart"],
        "tags": ["pallet", "high-density", "steel", "example"],
        "attributes": [spec("Beam capacity", "4,000", "lb"), spec("Upright height", "18", "ft"), spec("Material", "Steel"),
                       spec("Finish", "Powder-coated"), spec("Configuration", "Multi-deep")],
        "media": photos(4, 1), "related": ["Drive-In Racking"],
    },
    {
        "name": "Cantilever Racking", "category": "Racking Systems", "eyebrow": "Long loads",
        "tagline": "Arms without front columns for pipes, lumber and sheet goods.",
        "overview": "The load rests on arms fixed to the uprights, with nothing in front to block long or bulky items.\n" + NOTE,
        "highlights": ["Free access to long loads", "Single or double sided"],
        "tags": ["long loads", "steel", "example"],
        "attributes": [spec("Arm capacity", "2,200", "lb"), spec("Upright height", "16", "ft"), spec("Material", "Steel"),
                       spec("Finish", "Powder-coated"), spec("Configuration", "Single-deep")],
        "models": [{"name": "Single sided", "summary": ""}, {"name": "Double sided", "summary": ""}],
        "media": photos(3, 5),
    },
    {
        "name": "Rack Protector", "category": "Rack Safety", "eyebrow": "Rack protection",
        "tagline": "Takes the impact of the forklift instead of the upright.",
        "overview": "A rubber protector that wraps around the upright and absorbs the shock of a forklift.\n" + NOTE,
        "highlights": ["Controlled deformation absorbs the shock", "Wraps around the upright", "No loss of storage space"],
        "tags": ["forklift", "rubber", "example"], "warranty": "2-year durability warranty",
        "attributes": [spec("Protection height", "20", "in"), spec("Weight", "5.3", "lb"), spec("Material", "NR rubber"),
                       spec("Finish", "Black with yellow stripes"), spec("Temperature range", "0 to 160", "°F")],
        "models": [{"name": "PR80", "summary": "For 80 mm uprights"}, {"name": "PR100", "summary": "For 100 mm uprights"},
                   {"name": "PR120", "summary": "For 120 mm uprights"}],
        "media": photos(0, 1), "related": ["Safety Barrier", "Selective Pallet Racking"],
    },
    {
        "name": "Safety Barrier", "category": "Rack Safety", "eyebrow": "Guardrail",
        "tagline": "Keeps people and forklifts apart on walkways and at dock corners.",
        "overview": "A steel guardrail that marks a pedestrian route and stops a vehicle drifting into it.\n" + NOTE,
        "highlights": ["Visible yellow finish", "Fixed to the slab with anchors"],
        "tags": ["pedestrian", "steel", "forklift", "example"],
        "attributes": [spec("Weight", "42", "lb"), spec("Material", "Steel"), spec("Finish", "Yellow paint"), spec("Protection height", "40", "in")],
        "media": photos(2), "related": ["Rack Protector"],
    },
    {
        "name": "Wire Mesh Mezzanine", "category": "Shelving & Mezzanines", "eyebrow": "Extra floor",
        "tagline": "A second level over the floor you already have.",
        "overview": "A mezzanine on a steel frame with a wire mesh deck lets light and sprinkler water through.\n" + NOTE,
        "highlights": ["Light and sprinklers pass through the deck", "Stairs and gates available"],
        "tags": ["mezzanine", "steel", "example"],
        "attributes": [spec("Floor load", "125", "lb/ft²"), spec("Upright height", "10", "ft"), spec("Material", "Steel"), spec("Finish", "Galvanized")],
        "media": photos(5, 3),
    },
    {
        "name": "Rack Safety Inspection", "kind": "service", "category": "Services", "eyebrow": "Safety",
        "tagline": "An engineer inspects your racking and reports what is damaged.",
        "overview": "On-site inspection of the uprights, beams and anchors, with a written report and a repair plan.\n" + NOTE,
        "highlights": ["Report with photos of each damage", "Priority list of repairs"],
        "tags": ["inspection", "example"],
        "attributes": [spec("Duration", "1", "day"), spec("Deliverable", "Written report")],
        "media": [], "related": ["Rack Protector"],
    },
    {
        "name": "Warehouse Layout Study", "kind": "service", "category": "Services", "eyebrow": "Design",
        "tagline": "A layout drawn from your orders, your products and your trucks.",
        "overview": "A study of how the warehouse works today and a layout that fits tomorrow's volumes.\n" + NOTE,
        "highlights": ["Based on your own order and inventory data", "Layout drawing and capacity count"],
        "tags": ["design", "example"],
        "attributes": [spec("Duration", "3", "weeks"), spec("Deliverable", "Layout drawing and report")],
        "media": [], "related": ["Selective Pallet Racking"],
    },
]


def main():
    settings = Settings.from_env()
    engine = build_engine(settings)
    initialize(engine)
    made = skipped = 0
    with Session(engine) as session:
        categories = {}
        for position, name in enumerate(CATEGORIES):
            found = session.exec(select(CatalogCategory).where(CatalogCategory.name == name)).first()
            if not found:
                found = CatalogCategory(name=name, position=position)
                session.add(found)
                session.commit()
            categories[name] = found.id
        ids = {}
        for item in PRODUCTS:
            found = session.exec(select(CatalogProduct).where(CatalogProduct.name == item["name"])).first()
            if found:
                ids[item["name"]] = found.id
                skipped += 1
                continue
            body = ProductIn(
                **{k: v for k, v in item.items() if k not in ("category", "related")},
                category_id=categories[item["category"]],
                status="published",
            )
            product = CatalogProduct(slug=unique_slug(session, body.name), updated_by="seed", **build_fields(session, body))
            session.add(product)
            session.commit()
            ids[item["name"]] = product.id
            made += 1
        # The products are paired once all of them exist.
        for item in PRODUCTS:
            product = session.get(CatalogProduct, ids[item["name"]])
            if product and not product.related:
                product.related = [ids[n] for n in item.get("related", []) if n in ids and ids[n] != product.id]
                session.add(product)
        session.commit()
    print(f"Catalog examples: {made} created, {skipped} already there.")


main()
