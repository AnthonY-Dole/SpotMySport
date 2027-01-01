from datetime import date, datetime
from typing import Any

from geoalchemy2 import Geography, Geometry
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Computed,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class Place(Base):
    __tablename__ = "places"
    __table_args__ = (
        CheckConstraint("nature IN ('interieur', 'exterieur')", name="ck_places_nature"),
        Index("ix_places_location", "location", postgresql_using="gist"),
        Index("ix_places_route_geometry", "route_geometry", postgresql_using="gist"),
        Index("ix_places_sports", "sports", postgresql_using="gin"),
        Index("ix_places_search_vector", "search_vector", postgresql_using="gin"),
        Index("ix_places_city_code", "city_code"),
        Index("ix_places_type_famille", "type_famille"),
        Index("ix_places_primary_sport", "primary_sport"),
        Index("ix_places_postal_code", "postal_code"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    site_name: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    primary_sport: Mapped[str | None] = mapped_column(Text)
    sports: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, server_default=text("'{}'::text[]"), default=list
    )
    type_name: Mapped[str | None] = mapped_column(Text)
    type_famille: Mapped[str | None] = mapped_column(Text)
    nature: Mapped[str | None] = mapped_column(Text)
    address: Mapped[str | None] = mapped_column(Text)
    postal_code: Mapped[str | None] = mapped_column(Text)
    city_name: Mapped[str | None] = mapped_column(Text)
    city_code: Mapped[str | None] = mapped_column(Text)
    department_code: Mapped[str | None] = mapped_column(Text)
    department_name: Mapped[str | None] = mapped_column(Text)
    region_code: Mapped[str | None] = mapped_column(Text)
    region_name: Mapped[str | None] = mapped_column(Text)
    location: Mapped[Any] = mapped_column(
        Geography(geometry_type="POINT", srid=4326, spatial_index=False), nullable=False
    )
    route_geometry: Mapped[Any | None] = mapped_column(
        Geometry(geometry_type="MULTILINESTRING", srid=4326, spatial_index=False),
        nullable=True,
    )
    access_free: Mapped[bool | None] = mapped_column(Boolean)
    access_public: Mapped[bool | None] = mapped_column(Boolean)
    wheelchair: Mapped[bool | None] = mapped_column(Boolean)
    website: Mapped[str | None] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(Text)
    opening_hours: Mapped[str | None] = mapped_column(Text)
    features: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb"), default=dict
    )
    dimensions: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb"), default=dict
    )
    equipment_count: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("1"), default=1
    )
    equipment_breakdown: Mapped[dict[str, int]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb"), default=dict
    )
    raw_activities: Mapped[list[str] | None] = mapped_column(ARRAY(Text))
    search_vector: Mapped[Any] = mapped_column(
        TSVECTOR,
        Computed(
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
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("true"), default=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
    sources: Mapped[list["PlaceSource"]] = relationship(
        back_populates="place", cascade="all, delete-orphan"
    )


Index(
    "ix_places_name_unaccent_trgm",
    func.immutable_unaccent(func.lower(Place.name)),
    postgresql_using="gin",
)
Index(
    "ix_places_site_name_unaccent_trgm",
    func.immutable_unaccent(func.lower(func.coalesce(Place.site_name, ""))),
    postgresql_using="gin",
)


class PlaceSource(Base):
    __tablename__ = "place_sources"
    __table_args__ = (
        CheckConstraint(
            "source IN ('data_es', 'osm', 'contribution')", name="ck_place_sources_source"
        ),
        UniqueConstraint("source", "source_id", name="uq_place_sources_source_source_id"),
        Index("ix_place_sources_place_id", "place_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    place_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("places.id", ondelete="CASCADE"), nullable=False
    )
    source: Mapped[str] = mapped_column(Text, nullable=False)
    source_id: Mapped[str] = mapped_column(Text, nullable=False)
    source_updated_at: Mapped[date | None] = mapped_column(Date)
    licence: Mapped[str | None] = mapped_column(Text)
    source_url: Mapped[str | None] = mapped_column(Text)
    contributed_fields: Mapped[list[str] | None] = mapped_column(ARRAY(Text))
    place: Mapped[Place] = relationship(back_populates="sources")
