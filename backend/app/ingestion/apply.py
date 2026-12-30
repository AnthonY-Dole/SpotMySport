from collections.abc import Collection
from typing import Any, Literal, cast

from geoalchemy2 import WKTElement
from sqlalchemy import ARRAY, Text, bindparam, delete, select, text
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session

from app.ingestion.adapters.data_es import DATA_ES_LICENCE, DATA_ES_PORTAL_URL
from app.ingestion.normalize import NormalizedPlace
from app.models import City, Place, PlaceSource, PostalCode

DATA_ES_SOURCE_URL = DATA_ES_PORTAL_URL
OSM_FILLABLE_FIELDS: tuple[str, ...] = (
    "website",
    "phone",
    "opening_hours",
    "wheelchair",
    "description",
)


def _point(lat: float, lon: float) -> WKTElement:
    return WKTElement(f"POINT({lon} {lat})", srid=4326)


def apply_data_es_place(session: Session, item: NormalizedPlace) -> Literal["created", "updated"]:
    existing = session.scalar(
        select(PlaceSource).where(
            PlaceSource.source == "data_es", PlaceSource.source_id == item.source_id
        )
    )
    if existing is None:
        place = Place(
            name=item.name,
            site_name=item.site_name,
            description=item.description,
            primary_sport=item.primary_sport,
            sports=list(item.sports),
            type_name=item.type_name,
            type_famille=item.type_famille,
            nature=item.nature,
            address=item.address,
            postal_code=item.postal_code,
            city_name=item.city_name,
            city_code=item.city_code,
            department_code=item.department_code,
            department_name=item.department_name,
            region_code=item.region_code,
            region_name=item.region_name,
            location=_point(item.lat, item.lon),
            access_free=item.access_free,
            access_public=item.access_public,
            wheelchair=item.wheelchair,
            website=item.website,
            phone=item.phone,
            opening_hours=item.opening_hours,
            features=item.features,
            dimensions=item.dimensions,
            raw_activities=list(item.raw_activities),
            is_active=item.is_active,
        )
        source = PlaceSource(
            place=place,
            source="data_es",
            source_id=item.source_id,
            source_updated_at=item.source_updated_at,
            licence=DATA_ES_LICENCE,
            source_url=DATA_ES_PORTAL_URL,
            contributed_fields=[],
        )
        session.add(place)
        session.add(source)
        session.flush()
        return "created"

    place = existing.place
    place.name = item.name
    place.site_name = item.site_name
    place.type_name = item.type_name
    place.type_famille = item.type_famille
    place.nature = item.nature
    place.address = item.address
    place.postal_code = item.postal_code
    place.city_name = item.city_name
    place.city_code = item.city_code
    place.department_code = item.department_code
    place.department_name = item.department_name
    place.region_code = item.region_code
    place.region_name = item.region_name
    place.location = _point(item.lat, item.lon)
    place.access_free = item.access_free
    place.access_public = item.access_public
    place.features = item.features
    place.dimensions = item.dimensions
    place.raw_activities = list(item.raw_activities)
    place.is_active = item.is_active
    if item.sports:
        place.sports = list(item.sports)
        place.primary_sport = item.primary_sport
    for field in OSM_FILLABLE_FIELDS:
        value = getattr(item, field)
        if value is None:
            continue
        setattr(place, field, value)
        for source in place.sources:
            if (
                source.source == "osm"
                and source.contributed_fields
                and field in source.contributed_fields
            ):
                source.contributed_fields = [
                    name for name in source.contributed_fields if name != field
                ]
    existing.source_updated_at = item.source_updated_at
    existing.licence = DATA_ES_LICENCE
    existing.source_url = DATA_ES_PORTAL_URL
    session.flush()
    return "updated"


def refresh_reference_tables(session: Session) -> None:
    session.execute(delete(PostalCode))
    session.execute(delete(City))
    session.execute(
        text(
            """
            INSERT INTO cities (
                insee_code, name, department_code, department_name,
                region_code, region_name, lat, lon, place_count
            )
            SELECT
                city_code,
                COALESCE(mode() WITHIN GROUP (ORDER BY city_name), ''),
                mode() WITHIN GROUP (ORDER BY department_code),
                mode() WITHIN GROUP (ORDER BY department_name),
                mode() WITHIN GROUP (ORDER BY region_code),
                mode() WITHIN GROUP (ORDER BY region_name),
                AVG(ST_Y(location::geometry))::double precision,
                AVG(ST_X(location::geometry))::double precision,
                COUNT(*)
            FROM places
            WHERE is_active AND city_code IS NOT NULL
            GROUP BY city_code
            """
        )
    )
    session.execute(
        text(
            """
            INSERT INTO postal_codes (
                postal_code, insee_code, city_name,
                department_code, department_name, region_code, region_name
            )
            SELECT DISTINCT ON (postal_code, city_code)
                postal_code, city_code, city_name,
                department_code, department_name, region_code, region_name
            FROM places
            WHERE is_active
              AND postal_code IS NOT NULL
              AND city_code IS NOT NULL
              AND city_name IS NOT NULL
            ORDER BY postal_code, city_code, city_name
            """
        )
    )
    session.flush()


def retire_missing_data_es(session: Session, seen_ids: Collection[str]) -> int:
    session.execute(text("DROP TABLE IF EXISTS _seen_data_es"))
    session.execute(
        text("CREATE TEMP TABLE _seen_data_es (source_id text PRIMARY KEY) ON COMMIT DROP")
    )
    if seen_ids:
        session.execute(
            text(
                "INSERT INTO _seen_data_es (source_id) SELECT DISTINCT unnest(CAST(:ids AS text[]))"
            ).bindparams(bindparam("ids", type_=ARRAY(Text))),
            {"ids": list(seen_ids)},
        )
    result = cast(
        CursorResult[Any],
        session.execute(
            text(
                """
                UPDATE places p
                SET is_active = false
                WHERE p.is_active = true
                  AND EXISTS (
                      SELECT 1 FROM place_sources ps
                      WHERE ps.place_id = p.id AND ps.source = 'data_es'
                  )
                  AND NOT EXISTS (
                      SELECT 1
                      FROM place_sources ps
                      JOIN _seen_data_es seen ON seen.source_id = ps.source_id
                      WHERE ps.place_id = p.id AND ps.source = 'data_es'
                  )
                """
            )
        ),
    )
    session.execute(text("DROP TABLE IF EXISTS _seen_data_es"))
    session.flush()
    return int(result.rowcount or 0)
