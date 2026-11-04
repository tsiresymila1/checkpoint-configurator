"""Persist verified Zoho project references separately from tool settings."""

import sqlalchemy as sa
from alembic import op

revision = "0009_project_zoho"
down_revision = "0008_chat_workspace"
branch_labels = depends_on = None


def upgrade():
    op.add_column("projects", sa.Column("zoho_link", sa.JSON(), nullable=True))


def downgrade():
    raise RuntimeError("Restore a backup to downgrade linked project data.")
