"""A project can be delivered without a known date."""

import sqlalchemy as sa
from alembic import op

revision = "0029_delivered_jobs"
down_revision = "0028_drive_files"
branch_labels = depends_on = None


def upgrade():
    op.add_column("jobs", sa.Column("delivered", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.execute("UPDATE jobs SET delivered = 1 WHERE delivered_on IS NOT NULL")


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the delivered projects.")
