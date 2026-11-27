"""The catalog's first content: the 23 starter templates and the example machines and rack, published once.

A new installation (or one that was never filled) shows the Solution Browser with something in it: the templates and their
scores, the machines that fit a rack, a 3D model. It runs once per installation (a marker file in the data folder): what a
manager deletes or unpublishes afterwards does not come back. Everything is tagged for what it is (the templates "template",
the examples "example") and an entry that exists already (same name) is left alone."""

import logging
from types import SimpleNamespace

from sqlmodel import Session, select

from backend.features.catalog import router
from backend.features.catalog.models import CatalogProduct

logger = logging.getLogger("checkpoint.catalog")
MARKER = ".catalog-examples-v1"


def seed_examples(engine, settings) -> list[str]:
    """Add and publish the starter content once; the names added (empty when it was done before)."""
    marker = settings.data_dir / MARKER
    if marker.exists():
        return []
    author = SimpleNamespace(name="Examples")
    try:
        with Session(engine) as session:
            made = router.load_starter_templates(author, session)["created"] + router.load_example_equipment(author, session)["created"]
            for product in session.exec(select(CatalogProduct).where(CatalogProduct.name.in_(made))).all():
                product.status = "published"
                session.add(product)
            session.commit()
    except Exception:  # noqa: BLE001  the application starts without the examples rather than not starting
        logger.exception("The example catalog could not be added")
        return []
    marker.write_text("done\n", encoding="utf-8")
    return made
