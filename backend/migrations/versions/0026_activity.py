"""The activity log, and the sessions an administrator opens as a client."""

import sqlalchemy as sa
from alembic import op

revision = "0026_activity"
down_revision = "0025_client_follow_up"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "activity",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("at", sa.Float(), nullable=False, index=True),
        sa.Column("person", sa.String(), nullable=False),
        sa.Column("what", sa.String(), nullable=False),
    )
    op.add_column("auth_sessions", sa.Column("admin_id", sa.String(), nullable=True))


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the activity log.")
