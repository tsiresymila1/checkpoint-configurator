"""Where a file comes from in WorkDrive, so that it is not taken twice."""

import sqlalchemy as sa
from alembic import op

revision = "0028_drive_files"
down_revision = "0027_job_labels"
branch_labels = depends_on = None


def upgrade():
    op.add_column("job_files", sa.Column("drive_id", sa.String(), nullable=True))
    op.add_column("job_files", sa.Column("drive_version", sa.String(), nullable=True))


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the WorkDrive files.")
