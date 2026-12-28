"""The QR codes placed on the sites."""

import sqlalchemy as sa
from alembic import op

revision = "0027_job_labels"
down_revision = "0026_activity"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "job_labels",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("job_id", sa.String(), sa.ForeignKey("jobs.id"), nullable=False, index=True),
        sa.Column("place", sa.String(), nullable=False),
        sa.Column("tab", sa.String(), nullable=False),
        sa.Column("scans", sa.Integer(), nullable=False, server_default="0"),
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the QR codes.")
