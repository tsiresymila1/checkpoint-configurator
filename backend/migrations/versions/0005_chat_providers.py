"""Administrator-managed model endpoints with explicit user access."""

import sqlalchemy as sa
from alembic import op

revision = "0005_chat_providers"
down_revision = "0004_chat"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "chat_providers",
        sa.Column("id", sa.String, primary_key=True),
        sa.Column("name", sa.String, nullable=False),
        sa.Column("kind", sa.String, nullable=False),
        sa.Column("base_url", sa.String, nullable=False),
        sa.Column("secret", sa.Text, nullable=False),
        sa.Column("models", sa.JSON, nullable=False),
        sa.Column("default_model", sa.String, nullable=False),
        sa.Column("is_default", sa.Boolean, nullable=False),
        sa.Column("enabled", sa.Boolean, nullable=False),
        sa.Column("shared", sa.Boolean, nullable=False),
        sa.Column("allowed_users", sa.JSON, nullable=False),
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade model connections.")
