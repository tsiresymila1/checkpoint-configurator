"""Encrypted MCP OAuth credentials and short-lived authorization handshakes."""

import sqlalchemy as sa
from alembic import op

revision = "0007_mcp_oauth"
down_revision = "0006_chat_mcp_memory"
branch_labels = depends_on = None


def upgrade():
    op.add_column(
        "chat_mcp_connections",
        sa.Column("oauth_data", sa.Text, nullable=False, server_default=""),
    )
    op.create_table(
        "chat_mcp_oauth_flows",
        sa.Column("id", sa.String, primary_key=True),
        sa.Column("connection_id", sa.String, nullable=False),
        sa.Column("owner_id", sa.String, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("session_digest", sa.String, nullable=False),
        sa.Column("server_url", sa.Text, nullable=False),
        sa.Column("redirect_uri", sa.Text, nullable=False),
        sa.Column("status", sa.String, nullable=False),
        sa.Column("state_hash", sa.String, nullable=True),
        sa.Column("secret", sa.Text, nullable=False),
        sa.Column("message", sa.Text, nullable=False),
        sa.Column("expires_at", sa.Float, nullable=False),
        sa.Column("updated_at", sa.Float, nullable=False),
    )
    op.create_index(
        "ix_chat_mcp_oauth_flows_connection_id",
        "chat_mcp_oauth_flows",
        ["connection_id"],
    )
    op.create_index(
        "ix_chat_mcp_oauth_flows_owner_id", "chat_mcp_oauth_flows", ["owner_id"]
    )
    op.create_index(
        "ix_chat_mcp_oauth_flows_state_hash",
        "chat_mcp_oauth_flows",
        ["state_hash"],
        unique=True,
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade MCP OAuth.")
