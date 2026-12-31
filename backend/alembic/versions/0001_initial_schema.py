"""initial schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from geoalchemy2 import Geography
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
    op.execute("CREATE EXTENSION IF NOT EXISTS unaccent")
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    # unaccent(text) is STABLE, so wrap it in an IMMUTABLE function to index and generate.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION immutable_unaccent(text) RETURNS text
        LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS
        $$ SELECT public.unaccent('public.unaccent', $1) $$
        """
    )
    # array_to_string is STABLE in PostgreSQL; text[] formatting is deterministic.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION immutable_array_to_string(text[], text) RETURNS text
        LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
        $$ SELECT array_to_string($1, $2) $$
        """
    )

    op.create_table(
        "places",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("site_name", sa.Text()),
        sa.Column("description", sa.Text()),
        sa.Column("primary_sport", sa.Text()),
        sa.Column(
            "sports",
            postgresql.ARRAY(sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::text[]"),
        ),
        sa.Column("type_name", sa.Text()),
        sa.Column("type_famille", sa.Text()),
        sa.Column("nature", sa.Text()),
        sa.Column("address", sa.Text()),
        sa.Column("postal_code", sa.Text()),
        sa.Column("city_name", sa.Text()),
        sa.Column("city_code", sa.Text()),
        sa.Column("department_code", sa.Text()),
        sa.Column("department_name", sa.Text()),
        sa.Column("region_code", sa.Text()),
        sa.Column("region_name", sa.Text()),
        sa.Column(
            "location",
            Geography(geometry_type="POINT", srid=4326, spatial_index=False),
            nullable=False,
        ),
        sa.Column("access_free", sa.Boolean()),
        sa.Column("access_public", sa.Boolean()),
        sa.Column("wheelchair", sa.Boolean()),
        sa.Column("website", sa.Text()),
        sa.Column("phone", sa.Text()),
        sa.Column("opening_hours", sa.Text()),
        sa.Column(
            "features",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "dimensions",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("equipment_count", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column(
            "equipment_breakdown",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("raw_activities", postgresql.ARRAY(sa.Text())),
        sa.Column(
            "search_vector",
            postgresql.TSVECTOR(),
            sa.Computed(
                """
                setweight(
                    to_tsvector(
                        'french'::regconfig,
                        immutable_unaccent(coalesce(name, ''))
                    ),
                    'A'
                ) ||
                setweight(
                    to_tsvector(
                        'french'::regconfig,
                        immutable_unaccent(coalesce(site_name, ''))
                    ),
                    'B'
                ) ||
                setweight(
                    to_tsvector(
                        'french'::regconfig,
                        immutable_unaccent(coalesce(city_name, ''))
                    ),
                    'B'
                ) ||
                setweight(
                    to_tsvector(
                        'french'::regconfig,
                        immutable_unaccent(coalesce(type_name, ''))
                    ),
                    'C'
                ) ||
                setweight(
                    to_tsvector(
                        'french'::regconfig,
                        immutable_unaccent(coalesce(address, ''))
                    ),
                    'C'
                ) ||
                setweight(
                    to_tsvector(
                        'french'::regconfig,
                        immutable_unaccent(
                            coalesce(immutable_array_to_string(raw_activities, ' '), '') || ' ' ||
                            coalesce(immutable_array_to_string(sports, ' '), '')
                        )
                    ),
                    'C'
                )
                """,
                persisted=True,
            ),
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("nature IN ('interieur', 'exterieur')", name="ck_places_nature"),
    )
    op.create_index("ix_places_location", "places", ["location"], postgresql_using="gist")
    op.create_index("ix_places_sports", "places", ["sports"], postgresql_using="gin")
    op.create_index("ix_places_search_vector", "places", ["search_vector"], postgresql_using="gin")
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
    op.create_index("ix_places_city_code", "places", ["city_code"])
    op.create_index("ix_places_type_famille", "places", ["type_famille"])
    op.create_index("ix_places_primary_sport", "places", ["primary_sport"])
    op.create_index("ix_places_postal_code", "places", ["postal_code"])

    op.create_table(
        "place_sources",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column(
            "place_id",
            sa.BigInteger(),
            sa.ForeignKey("places.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("source_id", sa.Text(), nullable=False),
        sa.Column("source_updated_at", sa.Date()),
        sa.Column("licence", sa.Text()),
        sa.Column("source_url", sa.Text()),
        sa.Column("contributed_fields", postgresql.ARRAY(sa.Text())),
        sa.CheckConstraint("source IN ('data_es', 'osm')", name="ck_place_sources_source"),
        sa.UniqueConstraint("source", "source_id", name="uq_place_sources_source_source_id"),
    )
    op.create_index("ix_place_sources_place_id", "place_sources", ["place_id"])

    op.create_table(
        "cities",
        sa.Column("insee_code", sa.Text(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("department_code", sa.Text()),
        sa.Column("department_name", sa.Text()),
        sa.Column("region_code", sa.Text()),
        sa.Column("region_name", sa.Text()),
        sa.Column("lat", sa.Float()),
        sa.Column("lon", sa.Float()),
        sa.Column("place_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
    )
    op.execute(
        """
        CREATE INDEX ix_cities_name_unaccent_trgm
        ON cities USING gin (immutable_unaccent(lower(name)) gin_trgm_ops)
        """
    )

    op.create_table(
        "postal_codes",
        sa.Column("postal_code", sa.Text(), primary_key=True),
        sa.Column("insee_code", sa.Text(), primary_key=True),
        sa.Column("city_name", sa.Text(), nullable=False),
        sa.Column("department_code", sa.Text()),
        sa.Column("department_name", sa.Text()),
        sa.Column("region_code", sa.Text()),
        sa.Column("region_name", sa.Text()),
    )

    op.create_table(
        "import_runs",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("status", sa.Text(), nullable=False, server_default=sa.text("'running'")),
        sa.Column(
            "params",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "stats",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("error", sa.Text()),
        sa.CheckConstraint(
            "status IN ('running', 'success', 'partial', 'failed')",
            name="ck_import_runs_status",
        ),
    )

    op.create_table(
        "import_checkpoints",
        sa.Column("source", sa.Text(), primary_key=True),
        sa.Column("checkpoint_key", sa.Text(), primary_key=True),
        sa.Column(
            "payload",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )

    op.create_table(
        "contributions",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("place_id", sa.BigInteger(), sa.ForeignKey("places.id", ondelete="SET NULL")),
        sa.Column("sport", sa.Text()),
        sa.Column("city_name", sa.Text()),
        sa.Column("address", sa.Text()),
        sa.Column("lat", sa.Float()),
        sa.Column("lon", sa.Float()),
        sa.Column("status", sa.Text(), nullable=False, server_default="pending"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("kind IN ('new_place', 'report')", name="ck_contributions_kind"),
        sa.CheckConstraint(
            "status IN ('pending', 'accepted', 'rejected')",
            name="ck_contributions_status",
        ),
    )
    op.create_index("ix_contributions_place_id", "contributions", ["place_id"])
    op.create_index("ix_contributions_status_created_at", "contributions", ["status", "created_at"])


def downgrade() -> None:
    op.drop_table("contributions")
    op.drop_table("import_checkpoints")
    op.drop_table("import_runs")
    op.drop_table("postal_codes")
    op.drop_table("cities")
    op.drop_table("place_sources")
    op.drop_table("places")
    op.execute("DROP FUNCTION IF EXISTS immutable_array_to_string(text[], text)")
    op.execute("DROP FUNCTION IF EXISTS immutable_unaccent(text)")
