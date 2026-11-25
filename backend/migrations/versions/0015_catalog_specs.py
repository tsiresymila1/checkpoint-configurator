"""Solution Browser: the specs matrix (the specifications products can fill, and how the shop filters them)."""

from uuid import uuid4

import sqlalchemy as sa
from alembic import op

revision = "0015_catalog_specs"
down_revision = "0014_catalog"
branch_labels = depends_on = None


def upgrade():
    specs = op.create_table(
        "catalog_specs",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("section", sa.String(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("unit", sa.String(), nullable=False),
        sa.Column("options", sa.JSON(), nullable=False),
        sa.Column("filterable", sa.Boolean(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
    )
    op.create_index("ix_catalog_specs_name", "catalog_specs", ["name"], unique=True)
    # The one specification the client's plan names: the product type, which the SKU wizard knows.
    op.bulk_insert(
        specs,
        [
            {
                "id": str(uuid4()),
                "name": "Product type",
                "section": "product_type",
                "kind": "choice",
                "unit": "",
                "options": ["Pallet", "Case / carton", "Tote / bin", "Each / piece"],
                "filterable": True,
                "position": 0,
            }
        ],
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the catalog.")
