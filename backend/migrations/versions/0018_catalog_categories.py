"""Solution Browser: the families of the client's plan (renamed where they exist, added where they do not)."""

from uuid import uuid4

import sqlalchemy as sa
from alembic import op

revision = "0018_catalog_categories"
down_revision = "0017_catalog_fit"
branch_labels = depends_on = None

RENAMED = {"Racking Systems": "Storage Systems", "Rack Safety": "Safety Solutions"}
# In the order of the client's list. "Automation – Vehicles and Robots" is a family on its own: the catalog has no
# sub-families, so "under Automation" is in its name.
FAMILIES = [
    "Storage Systems",
    "Safety Solutions",
    "Shelving and Mezzanine",
    "Automated Solutions",
    "Conveyor and Sortation Solutions",
    "Packaging and Palletizing Systems",
    "Automation – Vehicles and Robots",
    "Material Handling Equipment",
]


def upgrade():
    table = sa.table("catalog_categories", sa.column("id", sa.String), sa.column("name", sa.String), sa.column("position", sa.Integer))
    connection = op.get_bind()
    names = {row.name.casefold(): row for row in connection.execute(sa.select(table.c.id, table.c.name, table.c.position))}
    for old, new in RENAMED.items():
        # A family that has the new name already is left alone (two families never share a name).
        if old.casefold() in names and new.casefold() not in names:
            connection.execute(table.update().where(table.c.id == names[old.casefold()].id).values(name=new))
            names[new.casefold()] = names.pop(old.casefold())
    position = max([row.position for row in names.values()], default=-1) + 1
    for name in FAMILIES:
        if name.casefold() not in names:
            connection.execute(table.insert().values(id=str(uuid4()), name=name, position=position))
            position += 1


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the catalog.")
