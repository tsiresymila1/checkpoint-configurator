"""Persist tool parameters and workspace collaborators without changing existing projects."""

from alembic import op
import sqlalchemy as sa

revision = "0002_workspaces"
down_revision = "0001_accounts"
branch_labels = depends_on = None


def upgrade():
    op.add_column(
        "projects",
        sa.Column("tool_settings", sa.JSON, nullable=False, server_default="{}"),
    )
    op.add_column(
        "projects",
        sa.Column("revision", sa.Integer, nullable=False, server_default="0"),
    )
    op.create_table(
        "project_members",
        sa.Column(
            "project_id", sa.String, sa.ForeignKey("projects.id"), primary_key=True
        ),
        sa.Column("user_id", sa.String, sa.ForeignKey("users.id"), primary_key=True),
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade workspace data.")
