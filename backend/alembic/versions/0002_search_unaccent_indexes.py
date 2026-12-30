"""accent-insensitive trigram indexes for place search

Revision ID: 0002_search_unaccent_indexes
Revises: 0001_initial
Create Date: 2026-12-30
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002_search_unaccent_indexes"
down_revision: str | None = "0001_initial"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # unaccent(text) is STABLE, so wrap it in an IMMUTABLE function to index it.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION immutable_unaccent(text) RETURNS text
        LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS
        $$ SELECT public.unaccent('public.unaccent', $1) $$
        """
    )
    op.execute(
        """
        CREATE INDEX ix_places_name_unaccent_trgm
        ON places USING gin (immutable_unaccent(lower(name)) gin_trgm_ops)
        """
    )
    op.execute(
        """
        CREATE INDEX ix_places_site_name_unaccent_trgm
        ON places USING gin (immutable_unaccent(lower(coalesce(site_name, ''))) gin_trgm_ops)
        """
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_places_site_name_unaccent_trgm")
    op.execute("DROP INDEX IF EXISTS ix_places_name_unaccent_trgm")
    op.execute("DROP FUNCTION IF EXISTS immutable_unaccent(text)")
