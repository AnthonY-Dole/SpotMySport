"""admin contributions

Revision ID: 0002_admin_contributions
Revises: 0001_initial_schema
Create Date: 2027-01-01
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0002_admin_contributions"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("ck_place_sources_source", "place_sources", type_="check")
    op.create_check_constraint(
        "ck_place_sources_source",
        "place_sources",
        "source IN ('data_es', 'osm', 'contribution')",
    )
    op.add_column(
        "contributions",
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("contributions", "reviewed_at")
    op.drop_constraint("ck_place_sources_source", "place_sources", type_="check")
    op.create_check_constraint(
        "ck_place_sources_source",
        "place_sources",
        "source IN ('data_es', 'osm')",
    )
