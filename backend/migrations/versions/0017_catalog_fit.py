"""Solution Browser: the rules that say when a template suits an operation (the `fit` of a catalog entry)."""

import sqlalchemy as sa
from alembic import op

revision = "0017_catalog_fit"
down_revision = "0016_catalog_use_cases"
branch_labels = depends_on = None


def upgrade():
    with op.batch_alter_table("catalog_products") as table:
        table.add_column(sa.Column("fit", sa.JSON(), nullable=False, server_default=sa.text("'{}'")))


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the catalog.")
