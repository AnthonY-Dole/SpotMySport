"""vtt trails

Revision ID: 0004_vtt_trails
Revises: 0003_contribution_rate_limit
Create Date: 2027-01-01
"""

from collections.abc import Sequence

import sqlalchemy as sa
from geoalchemy2 import Geometry

from alembic import op

revision: str = "0004_vtt_trails"
down_revision: str | None = "0003_contribution_rate_limit"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

BMX_RECLASSIFY_SQL = """
UPDATE places
SET primary_sport = 'bmx',
    sports = array_prepend(
        'bmx',
        ARRAY(
            SELECT sport
            FROM unnest(COALESCE(sports, '{}'::text[])) WITH ORDINALITY AS s(sport, ord)
            WHERE sport NOT IN ('bmx', 'cyclisme', 'athletisme')
            ORDER BY ord
        )
    )
WHERE lower(COALESCE(name, '')) LIKE ANY (
        ARRAY['%bmx%', '%bicross%', '%pump%track%', '%pumptrack%']
    )
    OR lower(COALESCE(type_name, '')) LIKE ANY (
        ARRAY['%bmx%', '%bicross%', '%pump%track%', '%pumptrack%']
    )
    OR lower(COALESCE(type_famille, '')) LIKE ANY (
        ARRAY['%bmx%', '%bicross%', '%pump%track%', '%pumptrack%']
    )
    OR EXISTS (
        SELECT 1
        FROM unnest(COALESCE(raw_activities, '{}'::text[])) AS activity
        WHERE lower(activity) LIKE ANY (
            ARRAY['%bmx%', '%bicross%', '%pump%track%', '%pumptrack%']
        )
    )
"""


def upgrade() -> None:
    op.add_column(
        "places",
        sa.Column(
            "route_geometry",
            Geometry(geometry_type="MULTILINESTRING", srid=4326, spatial_index=False),
            nullable=True,
        ),
    )
    op.execute(BMX_RECLASSIFY_SQL)


def downgrade() -> None:
    op.drop_column("places", "route_geometry")
