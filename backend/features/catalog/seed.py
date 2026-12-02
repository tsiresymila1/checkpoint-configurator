"""The catalog's first content: the 23 starter templates and the example machines and rack, published once.

A new installation (or one that was never filled) shows the Solution Browser with something in it: the templates and their
scores, the machines that fit a rack, a 3D model. It runs once per marker version (a marker file in the data folder): a
new version adds only the entries it introduces, and an entry that exists already (same name) is left alone. Everything is
tagged for what it is (the templates "template", the examples "example").

Later versions changed the example rack's model (STL to glTF with named parts), added specifications (equipment type,
compatible equipment, unit loads, speed) and added the Store organizer kit. An installation that was seeded before gets
those new entries once; a product that is already there is left alone."""

import logging
from types import SimpleNamespace

from sqlmodel import Session, select

from backend.features.catalog import examples, real_catalog, router
from backend.features.catalog.models import CatalogProduct

logger = logging.getLogger("checkpoint.catalog")
FIRST = ".catalog-examples-v1"
MARKER = ".catalog-examples-v6"
OLD_MODEL = "/examples/pallet-rack.stl"


def _new_model(session: Session) -> None:
    """The example rack shows the glTF (parts, section, explode) instead of the first STL."""
    name = examples.STORAGE[0]
    new = examples.STORAGE[4]
    for product in session.exec(select(CatalogProduct).where(CatalogProduct.name == name)).all():
        changed = False
        media = []
        for item in product.media:
            if item.get("kind") == "model3d" and item.get("link") == OLD_MODEL:
                item = {**item, "link": new, "title": "3D model"}
                changed = True
            media.append(item)
        if changed:
            product.media = media
            session.add(product)
    session.commit()


def _add_missing_attributes(session: Session) -> None:
    """The examples and the racking templates gain the specifications added later (equipment type, compatible equipment,
    unit loads, speed). Only a specification the entry does not have yet is added: what a manager typed stays."""
    for product in session.exec(select(CatalogProduct)).all():
        wanted = examples.known_attributes(product.name)
        if not wanted:
            continue
        have = {a.get("label", "").casefold() for a in product.attributes}
        missing = [a for a in wanted if a["label"].casefold() not in have]
        if missing:
            product.attributes = [*product.attributes, *missing]
            session.add(product)
    session.commit()


def seed_examples(engine, settings) -> list[str]:
    """Add and publish the starter content once; the names added (empty when it was done before)."""
    marker = settings.data_dir / MARKER
    if marker.exists():
        return []
    author = SimpleNamespace(name="Examples")
    made: list[str] = []
    try:
        with Session(engine) as session:
            if (settings.data_dir / FIRST).exists():
                _new_model(session)
                _add_missing_attributes(session)
            else:
                made = router.load_starter_templates(author, session)["created"]
                for product in session.exec(select(CatalogProduct).where(CatalogProduct.name.in_(made))).all():
                    product.status = "published"
                    session.add(product)
                session.commit()
            # The real products of known makers replace the invented examples of the first version.
            made += real_catalog.install(session, "Examples", router.unique_slug, publish=True, max_products=router.MAX_PRODUCTS)["created"]
    except Exception:  # noqa: BLE001  the application starts without the examples rather than not starting
        logger.exception("The example catalog could not be added")
        return []
    marker.write_text("done\n", encoding="utf-8")
    (settings.data_dir / FIRST).write_text("done\n", encoding="utf-8")
    return made
