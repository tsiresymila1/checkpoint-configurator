"""Solution Browser: the catalog of products and services, and what users pick in it."""

import sqlalchemy as sa
from alembic import op

revision = "0014_catalog"
down_revision = "0013_geo_routes_visits"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "catalog_categories",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
    )
    op.create_index("ix_catalog_categories_name", "catalog_categories", ["name"])
    op.create_table(
        "catalog_products",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("slug", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("category_id", sa.String(), sa.ForeignKey("catalog_categories.id"), nullable=True),
        sa.Column("eyebrow", sa.String(), nullable=False),
        sa.Column("tagline", sa.String(), nullable=False),
        sa.Column("overview", sa.String(), nullable=False),
        sa.Column("highlights", sa.JSON(), nullable=False),
        sa.Column("patent", sa.String(), nullable=False),
        sa.Column("warranty", sa.String(), nullable=False),
        sa.Column("tags", sa.JSON(), nullable=False),
        sa.Column("attributes", sa.JSON(), nullable=False),
        sa.Column("models", sa.JSON(), nullable=False),
        sa.Column("media", sa.JSON(), nullable=False),
        sa.Column("related", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("created_at", sa.Float(), nullable=False),
        sa.Column("updated_at", sa.Float(), nullable=False),
        sa.Column("updated_by", sa.String(), nullable=False),
    )
    op.create_index("ix_catalog_products_slug", "catalog_products", ["slug"], unique=True)
    op.create_index("ix_catalog_products_category_id", "catalog_products", ["category_id"])
    op.create_index("ix_catalog_products_status", "catalog_products", ["status"])
    op.create_table(
        "catalog_selections",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("owner_id", sa.String(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("project_id", sa.String(), sa.ForeignKey("projects.id"), nullable=True),
        sa.Column("product_id", sa.String(), sa.ForeignKey("catalog_products.id"), nullable=False),
        sa.Column("model", sa.String(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("note", sa.String(), nullable=False),
        sa.Column("created_at", sa.Float(), nullable=False),
    )
    op.create_index("ix_catalog_selections_owner_id", "catalog_selections", ["owner_id"])
    op.create_index("ix_catalog_selections_project_id", "catalog_selections", ["project_id"])
    op.create_index("ix_catalog_selections_product_id", "catalog_selections", ["product_id"])


def downgrade():
    raise RuntimeError("Restore a backup to downgrade the catalog.")
