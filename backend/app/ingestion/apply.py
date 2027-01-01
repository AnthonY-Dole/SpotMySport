import math
from collections.abc import Collection
from dataclasses import replace
from typing import Any, Literal, cast

from geoalchemy2 import WKTElement
from sqlalchemy import ARRAY, Text, bindparam, delete, func, select, text
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session

from app.domain.dedupe import (
    MatchCandidate,
    pick_data_es_match,
    pick_osm_match,
)
from app.domain.parsing import department_from_postcode, normalise_key
from app.ingestion.adapters.data_es import DATA_ES_LICENCE, DATA_ES_PORTAL_URL
from app.ingestion.normalize import NormalizedPlace
from app.models import City, Place, PlaceSource, PostalCode

DATA_ES_SOURCE_URL = DATA_ES_PORTAL_URL
OSM_LICENCE = "ODbL 1.0"
ROUTE_SIMPLIFY_TOLERANCE = 0.00002
OSM_FILLABLE_FIELDS: tuple[str, ...] = (
    "website",
    "phone",
    "opening_hours",
    "wheelchair",
    "description",
)


def _point(lat: float, lon: float) -> WKTElement:
    return WKTElement(f"POINT({lon} {lat})", srid=4326)


def _route_geometry(value: str) -> Any:
    return func.ST_SimplifyPreserveTopology(WKTElement(value, srid=4326), ROUTE_SIMPLIFY_TOLERANCE)


def osm_source_url(source_id: str) -> str:
    return f"https://www.openstreetmap.org/{source_id}"


def _place_from_item(item: NormalizedPlace) -> Place:
    return Place(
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
        route_geometry=(
            _route_geometry(item.route_geometry) if item.route_geometry is not None else None
        ),
        access_free=item.access_free,
        access_public=item.access_public,
        wheelchair=item.wheelchair,
        website=item.website,
        phone=item.phone,
        opening_hours=item.opening_hours,
        features=item.features,
        dimensions=item.dimensions,
        equipment_count=item.equipment_count,
        equipment_breakdown=item.equipment_breakdown,
        raw_activities=list(item.raw_activities),
        is_active=item.is_active,
    )


def apply_data_es_place(session: Session, item: NormalizedPlace) -> Literal["created", "updated"]:
    source_ids = list(dict.fromkeys(item.source_ids or (item.source_id,)))
    existing_sources = list(
        session.scalars(
            select(PlaceSource).where(
                PlaceSource.source == "data_es", PlaceSource.source_id.in_(source_ids)
            )
        )
    )
    if not existing_sources:
        place = _place_from_item(item)
        session.add(place)
        for source_id in source_ids:
            session.add(
                PlaceSource(
                    place=place,
                    source="data_es",
                    source_id=source_id,
                    source_updated_at=item.source_updated_at,
                    licence=DATA_ES_LICENCE,
                    source_url=DATA_ES_PORTAL_URL,
                    contributed_fields=[],
                )
            )
        session.flush()
        return "created"

    place = existing_sources[0].place
    attached_ids = {source.source_id for source in existing_sources}
    for source_id in source_ids:
        if source_id not in attached_ids:
            session.add(
                PlaceSource(
                    place=place,
                    source="data_es",
                    source_id=source_id,
                    source_updated_at=item.source_updated_at,
                    licence=DATA_ES_LICENCE,
                    source_url=DATA_ES_PORTAL_URL,
                    contributed_fields=[],
                )
            )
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
    place.equipment_count = item.equipment_count
    place.equipment_breakdown = item.equipment_breakdown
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
    for source in existing_sources:
        source.source_updated_at = item.source_updated_at
        source.licence = DATA_ES_LICENCE
        source.source_url = DATA_ES_PORTAL_URL
    session.flush()
    return "updated"


_STREET_WORKOUT_FALLBACK = "Street workout"


def _pick_nearest_city(
    cities: list[tuple[str, str, float, float, str | None, str | None, str | None, str | None]],
    lat: float,
    lon: float,
) -> tuple[str, str, float, float, str | None, str | None, str | None, str | None] | None:
    if not cities:
        return None
    cos_lat = math.cos(math.radians(lat))
    best = None
    best_distance = float("inf")
    for city in cities:
        d_lat = city[2] - lat
        d_lon = (city[3] - lon) * cos_lat
        distance = d_lat * d_lat + d_lon * d_lon
        if distance < best_distance:
            best = city
            best_distance = distance
    return best


def _nearest_city(
    session: Session, lat: float, lon: float
) -> tuple[str, str, float, float, str | None, str | None, str | None, str | None] | None:
    cities = session.info.get("osm_city_rows")
    if cities is None:
        rows = session.execute(
            select(
                City.insee_code,
                City.name,
                City.lat,
                City.lon,
                City.department_code,
                City.department_name,
                City.region_code,
                City.region_name,
            ).where(City.lat.is_not(None), City.lon.is_not(None))
        ).all()
        cities = [tuple(row) for row in rows]
        session.info["osm_city_rows"] = cities
    return _pick_nearest_city(cities, lat, lon)


def resolve_osm_city(session: Session, item: NormalizedPlace) -> NormalizedPlace:
    updates: dict[str, Any] = {}
    if item.city_code is None and item.postal_code is not None:
        rows = list(
            session.scalars(select(PostalCode).where(PostalCode.postal_code == item.postal_code))
        )
        if item.city_name is not None:
            target = normalise_key(item.city_name)
            rows = [row for row in rows if normalise_key(row.city_name) == target]
        if len(rows) == 1:
            row = rows[0]
            updates["city_code"] = row.insee_code
            if item.city_name is None:
                updates["city_name"] = row.city_name
            if item.department_code is None:
                updates["department_code"] = row.department_code
            if item.department_name is None:
                updates["department_name"] = row.department_name
            if item.region_code is None:
                updates["region_code"] = row.region_code
            if item.region_name is None:
                updates["region_name"] = row.region_name
    if updates.get("department_code", item.department_code) is None:
        department = department_from_postcode(item.postal_code)
        if department is not None:
            updates["department_code"] = department
    if item.name == _STREET_WORKOUT_FALLBACK:
        city_name = updates.get("city_name", item.city_name)
        if city_name is None:
            nearest = _nearest_city(session, item.lat, item.lon)
            if nearest is not None:
                insee_code, name, _, _, dep_code, dep_name, reg_code, reg_name = nearest
                if item.city_code is None:
                    updates["city_code"] = insee_code
                updates["city_name"] = name
                if item.department_code is None and dep_code is not None:
                    updates["department_code"] = dep_code
                if item.department_name is None and dep_name is not None:
                    updates["department_name"] = dep_name
                if item.region_code is None and reg_code is not None:
                    updates["region_code"] = reg_code
                if item.region_name is None and reg_name is not None:
                    updates["region_name"] = reg_name
                city_name = name
        if city_name is not None:
            updates["name"] = f"{_STREET_WORKOUT_FALLBACK} {city_name}"
    if not updates:
        return item
    return replace(item, **updates)


def query_match_candidates(
    session: Session,
    lat: float,
    lon: float,
    *,
    radius_m: float,
    source: Literal["data_es", "osm"],
) -> list[MatchCandidate]:
    rows = session.execute(
        text(
            """
            SELECT
                p.id,
                ST_Y(p.location::geometry) AS lat,
                ST_X(p.location::geometry) AS lon,
                ST_Distance(
                    p.location,
                    ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
                ) AS distance_m,
                p.name,
                p.site_name,
                p.sports,
                p.type_famille
            FROM places p
            WHERE p.is_active
              AND EXISTS (
                  SELECT 1 FROM place_sources ps
                  WHERE ps.place_id = p.id AND ps.source = :source
              )
              AND ST_DWithin(
                  p.location,
                  ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                  :radius_m
              )
            """
        ),
        {"lat": lat, "lon": lon, "radius_m": radius_m, "source": source},
    ).mappings()
    return [
        MatchCandidate(
            place_id=int(row["id"]),
            lat=float(row["lat"]),
            lon=float(row["lon"]),
            distance_m=float(row["distance_m"]),
            name=str(row["name"]),
            site_name=row["site_name"],
            sports=frozenset(row["sports"] or []),
            type_famille=row["type_famille"],
        )
        for row in rows
    ]


def _overwrite_standalone_place(place: Place, item: NormalizedPlace) -> None:
    place.name = item.name
    place.site_name = item.site_name
    place.description = item.description
    place.primary_sport = item.primary_sport
    place.sports = list(item.sports)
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
    place.route_geometry = (
        _route_geometry(item.route_geometry) if item.route_geometry is not None else None
    )
    place.access_free = item.access_free
    place.access_public = item.access_public
    place.wheelchair = item.wheelchair
    place.website = item.website
    place.phone = item.phone
    place.opening_hours = item.opening_hours
    place.features = item.features
    place.dimensions = item.dimensions
    place.equipment_count = item.equipment_count
    place.equipment_breakdown = item.equipment_breakdown
    place.raw_activities = list(item.raw_activities)
    place.is_active = item.is_active


def _fill_empty_merged_fields(place: Place, item: NormalizedPlace) -> list[str]:
    contributed: list[str] = []
    for field in OSM_FILLABLE_FIELDS:
        value = getattr(item, field)
        if value is None:
            continue
        if field == "wheelchair" and value is not True:
            continue
        if getattr(place, field) is None:
            setattr(place, field, value)
            contributed.append(field)
    if not place.sports:
        place.sports = list(item.sports)
        place.primary_sport = item.primary_sport
        contributed.append("sports")
    return contributed


def _refresh_merged_osm_fields(place: Place, source: PlaceSource, item: NormalizedPlace) -> None:
    previous = set(source.contributed_fields or [])
    contributed: list[str] = []
    if "sports" in previous:
        place.sports = list(item.sports)
        place.primary_sport = item.primary_sport
        contributed.append("sports")
    for field in OSM_FILLABLE_FIELDS:
        value = getattr(item, field)
        if field == "wheelchair" and value is not True:
            value = None
        if field in previous:
            setattr(place, field, value)
            if value is not None:
                contributed.append(field)
        elif value is not None and getattr(place, field) is None:
            setattr(place, field, value)
            contributed.append(field)
    source.contributed_fields = contributed


def apply_osm_place(
    session: Session, item: NormalizedPlace
) -> Literal["created", "merged", "updated", "skipped"]:
    existing = session.scalar(
        select(PlaceSource).where(
            PlaceSource.source == "osm", PlaceSource.source_id == item.source_id
        )
    )
    if existing is not None:
        place = existing.place
        existing.source_updated_at = item.source_updated_at
        has_data_es = any(source.source == "data_es" for source in place.sources)
        if has_data_es:
            _refresh_merged_osm_fields(place, existing, item)
        else:
            resolved = resolve_osm_city(session, item)
            _overwrite_standalone_place(place, resolved)
            existing.source_url = osm_source_url(resolved.source_id)
        session.flush()
        return "updated"

    resolved = resolve_osm_city(session, item)
    data_es_candidates = query_match_candidates(
        session, resolved.lat, resolved.lon, radius_m=40.0, source="data_es"
    )
    data_es_match = pick_data_es_match(
        resolved.name, resolved.sports, resolved.type_famille, data_es_candidates
    )
    if data_es_match is not None:
        matched_place = session.get(Place, data_es_match.place_id)
        if matched_place is None:
            return "skipped"
        contributed = _fill_empty_merged_fields(matched_place, resolved)
        session.add(
            PlaceSource(
                place_id=matched_place.id,
                source="osm",
                source_id=resolved.source_id,
                source_updated_at=resolved.source_updated_at,
                licence=OSM_LICENCE,
                source_url=osm_source_url(resolved.source_id),
                contributed_fields=contributed,
            )
        )
        session.flush()
        return "merged"

    osm_candidates = query_match_candidates(
        session, resolved.lat, resolved.lon, radius_m=25.0, source="osm"
    )
    osm_match = pick_osm_match(
        resolved.name,
        resolved.sports,
        resolved.type_famille,
        osm_candidates,
    )
    if osm_match is not None:
        osm_place = session.get(Place, osm_match.place_id)
        if osm_place is None:
            return "skipped"
        session.add(
            PlaceSource(
                place_id=osm_place.id,
                source="osm",
                source_id=resolved.source_id,
                source_updated_at=resolved.source_updated_at,
                licence=OSM_LICENCE,
                source_url=osm_source_url(resolved.source_id),
                contributed_fields=[],
            )
        )
        if normalise_key(resolved.name) != normalise_key(osm_place.name):
            osm_place.equipment_count = (osm_place.equipment_count or 1) + 1
            breakdown = dict(osm_place.equipment_breakdown or {})
            label = resolved.type_name or resolved.type_famille or resolved.primary_sport
            breakdown[label] = breakdown.get(label, 0) + 1
            osm_place.equipment_breakdown = breakdown
        session.flush()
        return "merged"

    place = _place_from_item(resolved)
    session.add(place)
    session.flush()
    session.add(
        PlaceSource(
            place_id=place.id,
            source="osm",
            source_id=resolved.source_id,
            source_updated_at=resolved.source_updated_at,
            licence=OSM_LICENCE,
            source_url=osm_source_url(resolved.source_id),
            contributed_fields=[],
        )
    )
    session.flush()
    return "created"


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
