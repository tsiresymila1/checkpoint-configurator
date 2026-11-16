"""GeoView: saved routes (shareable with the team) and the log of field visits."""

import sqlalchemy as sa
from alembic import op

revision = "0013_geo_routes_visits"
down_revision = "0012_geocodes"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "geo_routes",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("owner_id", sa.String(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column("summary", sa.JSON(), nullable=False),
        sa.Column("shared", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.Float(), nullable=False),
        sa.Column("updated_at", sa.Float(), nullable=False),
    )
    op.create_index("ix_geo_routes_owner_id", "geo_routes", ["owner_id"])
    op.create_table(
        "geo_visits",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("owner_id", sa.String(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("record_key", sa.String(), nullable=False),
        sa.Column("module", sa.String(), nullable=False),
        sa.Column("record_name", sa.String(), nullable=False),
        sa.Column("address", sa.String(), nullable=False),
        sa.Column("lat", sa.Float(), nullable=True),
        sa.Column("lng", sa.Float(), nullable=True),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("planned_for", sa.String(), nullable=False),
        sa.Column("route_id", sa.String(), nullable=True),
        sa.Column("outcome", sa.String(), nullable=False),
        sa.Column("note", sa.String(), nullable=False),
        sa.Column("checked_in_at", sa.Float(), nullable=True),
        sa.Column("check_in_lat", sa.Float(), nullable=True),
        sa.Column("check_in_lng", sa.Float(), nullable=True),
        sa.Column("created_at", sa.Float(), nullable=False),
        sa.Column("updated_at", sa.Float(), nullable=False),
    )
    op.create_index("ix_geo_visits_owner_id", "geo_visits", ["owner_id"])
    op.create_index("ix_geo_visits_record_key", "geo_visits", ["record_key"])
    op.create_index("ix_geo_visits_status", "geo_visits", ["status"])


def downgrade():
    raise RuntimeError("Restore a backup to downgrade saved routes and visits.")
