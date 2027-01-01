"""Know when a Wizard Lite project was last opened, and when its owner was told it will be deleted."""

import sqlalchemy as sa
from alembic import op

revision = "0033_lite_keeping"
down_revision = "0032_lite_problems"
branch_labels = depends_on = None


def upgrade():
    op.add_column("lite_projects", sa.Column("opened_at", sa.Float(), nullable=False, server_default="0"))
    op.add_column("lite_projects", sa.Column("warned_at", sa.Float(), nullable=True))
    op.execute("UPDATE lite_projects SET opened_at = updated_at")


def downgrade():
    op.drop_column("lite_projects", "warned_at")
    op.drop_column("lite_projects", "opened_at")
