"""Persistent MCP connections and reusable conversation summaries."""

import sqlalchemy as sa
from alembic import op

revision = "0006_chat_mcp_memory"
down_revision = "0005_chat_providers"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "chat_mcp_connections",
        sa.Column("id", sa.String, primary_key=True),
        sa.Column("label", sa.String, nullable=False),
        sa.Column("url", sa.Text, nullable=False),
        sa.Column("transport", sa.String, nullable=False),
        sa.Column("secret", sa.Text, nullable=False),
        sa.Column("enabled", sa.Boolean, nullable=False),
        sa.Column("inherit_auth", sa.Boolean, nullable=False),
    )
    op.add_column(
        "chat_threads", sa.Column("summary", sa.Text, nullable=False, server_default="")
    )
    op.add_column(
        "chat_threads",
        sa.Column("summarized_count", sa.Integer, nullable=False, server_default="0"),
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade chat memory and MCP connections.")
