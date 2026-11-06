"""Store small admin-managed integration settings (e.g. the WorkDrive root folder)."""

import sqlalchemy as sa
from alembic import op

revision = "0010_integration_settings"
down_revision = "0009_project_zoho"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "integration_settings",
        sa.Column("key", sa.String(), primary_key=True),
        sa.Column("value", sa.JSON(), nullable=False),
        sa.Column("updated_at", sa.Float(), nullable=False),
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade integration settings.")
