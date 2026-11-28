"""Solution Browser: "Unit" for the single pieces, the equipment type and the list of compatible equipment.

- The unit load "Each / piece" is called "Unit" (in the Product type specification and in the products that carry it).
- New specifications: "Equipment type" (what a machine is), "Compatible equipment" (the machine types a storage system
  works with: what links equipment to a system), "Unit loads handled" (a list, for a machine that takes several) and
  "Travel speed"."""

from uuid import uuid4

import sqlalchemy as sa
from alembic import op

revision = "0020_catalog_unit_loads"
down_revision = "0019_catalog_equipment_specs"
branch_labels = depends_on = None

TYPES = ["Counterbalance forklift", "Reach truck", "VNA truck", "Order picker", "Pallet stacker", "Autonomous forklift"]
# (name, section, kind, unit, options, filterable)
SPECS = [
    ("Equipment type", "product_type", "choice", "", TYPES, True),
    ("Compatible equipment", "other", "text", "", [], False),
    ("Unit loads handled", "product_type", "text", "", [], False),
    ("Travel speed", "performance", "number", "km/h", [], True),
]


def upgrade():
    connection = op.get_bind()
    specs = sa.table(
        "catalog_specs",
        sa.column("id", sa.String),
        sa.column("name", sa.String),
        sa.column("section", sa.String),
        sa.column("kind", sa.String),
        sa.column("unit", sa.String),
        sa.column("options", sa.JSON),
        sa.column("filterable", sa.Boolean),
        sa.column("position", sa.Integer),
    )
    products = sa.table("catalog_products", sa.column("id", sa.String), sa.column("attributes", sa.JSON))
    rows = connection.execute(sa.select(specs.c.id, specs.c.name, specs.c.options, specs.c.position)).all()
    for row in rows:
        if row.name.casefold() == "product type" and isinstance(row.options, list) and "Each / piece" in row.options:
            options = ["Unit" if o == "Each / piece" else o for o in row.options]
            connection.execute(specs.update().where(specs.c.id == row.id).values(options=options))
    for row in connection.execute(sa.select(products.c.id, products.c.attributes)).all():
        found = row.attributes if isinstance(row.attributes, list) else []
        if any(isinstance(a, dict) and a.get("value") == "Each / piece" for a in found):
            fixed = [{**a, "value": "Unit"} if isinstance(a, dict) and a.get("value") == "Each / piece" else a for a in found]
            connection.execute(products.update().where(products.c.id == row.id).values(attributes=fixed))
    names = {row.name.casefold() for row in rows}
    position = max([row.position for row in rows], default=-1) + 1
    for name, section, kind, unit, options, filterable in SPECS:
        if name.casefold() in names:
            continue
        connection.execute(
            specs.insert().values(
                id=str(uuid4()), name=name, section=section, kind=kind, unit=unit, options=options, filterable=filterable, position=position
            )
        )
        position += 1


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the catalog.")
