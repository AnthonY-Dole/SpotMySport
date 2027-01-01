"""route geometry spatial index

Revision ID: 0005_route_geometry_index
Revises: 0004_vtt_trails
Create Date: 2027-01-01
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0005_route_geometry_index"
down_revision: str | None = "0004_vtt_trails"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "ix_places_route_geometry",
        "places",
        ["route_geometry"],
        unique=False,
        postgresql_using="gist",
    )


def downgrade() -> None:
    op.drop_index("ix_places_route_geometry", table_name="places")
