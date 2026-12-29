"""Give external accounts an independent Warehouse Wizard Lite entitlement."""

import sqlalchemy as sa
from alembic import op

revision = "0031_platform_access"
down_revision = "0030_wizard_lite"
branch_labels = depends_on = None


def upgrade():
    op.add_column("users", sa.Column("lite_access", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.execute("UPDATE users SET lite_access = 1 WHERE role = 'lite_user'")


def downgrade():
    raise RuntimeError("Restore a backup to downgrade platform access.")
