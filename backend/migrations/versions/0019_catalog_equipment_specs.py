"""Solution Browser: a first set of specifications for storage systems and handling equipment (editable in the matrix).

They are the parameters the client's plan names (weight, height, throughput, aisle, speed, budget). Storage systems and
equipment share "Load capacity"; the others come in pairs a storage system and a machine are compared on: the height a
system stores up to and the height a machine lifts to, the aisle a system gives and the aisle a machine needs."""

from uuid import uuid4

import sqlalchemy as sa
from alembic import op

revision = "0019_catalog_equipment_specs"
down_revision = "0018_catalog_categories"
branch_labels = depends_on = None

# (name, section, kind, unit, options)
SPECS = [
    ("Load capacity", "performance", "number", "kg", []),
    ("Throughput", "performance", "number", "pallets/h", []),
    ("Automation level", "performance", "choice", "", ["Manual", "Mechanized", "Automated"]),
    ("Max storage height", "size", "number", "m", []),
    ("Aisle width", "size", "number", "m", []),
    ("Lift height", "size", "number", "m", []),
    ("Min aisle width", "size", "number", "m", []),
    ("Selectivity", "selectivity", "choice", "", ["100%", "Medium", "Low (dense)"]),
    ("Price", "other", "number", "CAD", []),
]


def upgrade():
    table = sa.table(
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
    connection = op.get_bind()
    rows = connection.execute(sa.select(table.c.name, table.c.position)).all()
    names = {row.name.casefold() for row in rows}
    position = max([row.position for row in rows], default=-1) + 1
    for name, section, kind, unit, options in SPECS:
        if name.casefold() in names:
            continue
        connection.execute(
            table.insert().values(
                id=str(uuid4()), name=name, section=section, kind=kind, unit=unit, options=options, filterable=True, position=position
            )
        )
        position += 1


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the catalog.")
