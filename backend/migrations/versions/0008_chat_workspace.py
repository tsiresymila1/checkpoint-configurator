"""Bind tool conversations to a workspace and its active tool."""

import sqlalchemy as sa
from alembic import op

revision = "0008_chat_workspace"
down_revision = "0007_mcp_oauth"
branch_labels = depends_on = None


def upgrade():
    op.add_column("chat_threads", sa.Column("workspace_id", sa.String, nullable=True))
    op.add_column("chat_threads", sa.Column("workspace_tool", sa.String, nullable=True))


def downgrade():
    raise RuntimeError("Restore a backup to downgrade workspace chat history.")
