"""Solution Browser: feet for what is large, miles an hour for the speed of a machine.

The specifications of heights and aisles (max storage height, lift height, aisle width, minimum aisle width) were
in metres and the speed in km/h; they are now in feet and mph, the units the shop shows. The values already written are
converted (a value in another unit, inches for example, is left as it is: the shop reads each value in its own unit)."""

import sqlalchemy as sa
from alembic import op

revision = "0021_catalog_feet_inches"
down_revision = "0020_catalog_unit_loads"
branch_labels = depends_on = None

FEET = 3.28084
LENGTHS = {"max storage height", "lift height", "aisle width", "min aisle width"}


def _number(text):
    try:
        return float(str(text).replace(",", ""))
    except ValueError:
        return None


def _text(value: float) -> str:
    return f"{value:.1f}".rstrip("0").rstrip(".")


def convert(a):
    """One specification of a product in feet / mph: a metre length or a km/h speed is converted, anything else is kept."""
    if not isinstance(a, dict):
        return a
    label, unit, number = str(a.get("label", "")).casefold(), str(a.get("unit", "")).strip().lower(), _number(a.get("value"))
    if number is not None and label in LENGTHS and unit in ("m", "metre", "metres", "meter", "meters"):
        return {**a, "value": _text(number * FEET), "unit": "ft"}
    if number is not None and label == "travel speed" and unit in ("km/h", "kph"):
        return {**a, "value": _text(number / 1.609), "unit": "mph"}
    return a


def upgrade():
    connection = op.get_bind()
    specs = sa.table("catalog_specs", sa.column("id", sa.String), sa.column("name", sa.String), sa.column("unit", sa.String))
    products = sa.table("catalog_products", sa.column("id", sa.String), sa.column("attributes", sa.JSON))
    for row in connection.execute(sa.select(specs.c.id, specs.c.name, specs.c.unit)).all():
        name = row.name.casefold()
        if name in LENGTHS and row.unit.strip().lower() in ("m", "metre", "metres", "meter", "meters", ""):
            connection.execute(specs.update().where(specs.c.id == row.id).values(unit="ft"))
        elif name == "travel speed" and row.unit.strip().lower() in ("km/h", "kph", ""):
            connection.execute(specs.update().where(specs.c.id == row.id).values(unit="mph"))
    for row in connection.execute(sa.select(products.c.id, products.c.attributes)).all():
        found = row.attributes if isinstance(row.attributes, list) else []
        fixed = [convert(a) for a in found]
        if fixed != found:
            connection.execute(products.update().where(products.c.id == row.id).values(attributes=fixed))


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the catalog.")
