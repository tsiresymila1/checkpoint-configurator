"""Solution Browser: the customers who use a product (use cases with their logo)."""

import sqlalchemy as sa
from alembic import op

revision = "0016_catalog_use_cases"
down_revision = "0015_catalog_specs"
branch_labels = depends_on = None


def upgrade():
    with op.batch_alter_table("catalog_products") as table:
        table.add_column(sa.Column("use_cases", sa.JSON(), nullable=False, server_default=sa.text("'[]'")))


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the catalog.")
