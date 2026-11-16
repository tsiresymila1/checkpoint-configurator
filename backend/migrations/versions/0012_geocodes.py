"""Keep where addresses are, so GeoView asks a map service for an address only once."""

import sqlalchemy as sa
from alembic import op

revision = "0012_geocodes"
down_revision = "0011_analysis_runs"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "geocodes",
        sa.Column("key", sa.String(300), primary_key=True),
        sa.Column("found", sa.Boolean(), nullable=False),
        sa.Column("lat", sa.Float(), nullable=True),
        sa.Column("lng", sa.Float(), nullable=True),
        sa.Column("label", sa.String(), nullable=False),
        sa.Column("precision", sa.String(), nullable=False),
        sa.Column("source", sa.String(), nullable=False),
        sa.Column("created_at", sa.Float(), nullable=False),
    )


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the address cache.")
