from typing import Any

from geoalchemy2 import Geography, Geometry
from sqlalchemy import Text, any_, cast, func, literal, or_, select
from sqlalchemy.orm import Session

from app.api.deps import PlaceFilters
from app.models.place import Place, PlaceSource
from app.schemas.place import PlaceDetail, PlacePage, PlaceSourceOut, PlaceSummary

_GEOMETRY = Geometry("POINT", srid=4326)
_GEOGRAPHY = Geography(geometry_type="GEOMETRY", srid=4326)


def _lat_expr() -> Any:
    return func.ST_Y(cast(Place.location, _GEOMETRY))


def _lon_expr() -> Any:
    return func.ST_X(cast(Place.location, _GEOMETRY))


def _reference_point(lat: float, lon: float) -> Any:
    return cast(func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326), _GEOGRAPHY)


def _build_conditions(filters: PlaceFilters) -> tuple[list[Any], Any | None, Any | None]:
    conditions: list[Any] = [Place.is_active.is_(True)]
    conditions.append(Place.primary_sport.is_distinct_from("fitness"))
    tsquery: Any | None = None
    distance: Any | None = None

    if filters.city_code:
        conditions.append(Place.city_code == filters.city_code)
    if filters.sport:
        conditions.append(literal(filters.sport, type_=Text) == any_(Place.sports))
    if filters.type_famille:
        conditions.append(Place.type_famille == filters.type_famille)
    if filters.access_free is not None:
        conditions.append(Place.access_free.is_(filters.access_free))
    if filters.nature is not None:
        conditions.append(Place.nature == filters.nature)
    if filters.wheelchair is not None:
        conditions.append(Place.wheelchair.is_(filters.wheelchair))

    for key in filters.features:
        value = Place.features[key].astext
        conditions.append(value.is_not(None))
        conditions.append(value.notin_(("false", "0", "")))

    if filters.bbox is not None:
        min_lon, min_lat, max_lon, max_lat = filters.bbox
        envelope = func.ST_MakeEnvelope(min_lon, min_lat, max_lon, max_lat, 4326)
        conditions.append(Place.location.op("&&")(cast(envelope, _GEOGRAPHY)))

    if filters.lat is not None and filters.lon is not None and filters.radius_km is not None:
        point = _reference_point(filters.lat, filters.lon)
        distance = func.ST_Distance(Place.location, point)
        conditions.append(func.ST_DWithin(Place.location, point, filters.radius_km * 1000.0))

    if filters.q:
        q = filters.q
        tsquery = func.websearch_to_tsquery("french", func.unaccent(q))
        like = func.immutable_unaccent(func.lower(f"%{q}%"))
        name_unaccent = func.immutable_unaccent(func.lower(Place.name))
        conditions.append(
            or_(
                Place.search_vector.op("@@")(tsquery),
                name_unaccent.op("%")(func.immutable_unaccent(func.lower(q))),
                name_unaccent.like(like),
                func.immutable_unaccent(func.lower(func.coalesce(Place.site_name, ""))).like(like),
            )
        )

    return conditions, tsquery, distance


def search_places(session: Session, filters: PlaceFilters, *, page: int, limit: int) -> PlacePage:
    conditions, tsquery, distance = _build_conditions(filters)

    total = session.scalar(select(func.count()).select_from(Place).where(*conditions)) or 0

    order_by: list[Any] = []
    if tsquery is not None:
        order_by.append(func.ts_rank_cd(Place.search_vector, tsquery).desc())
    if distance is not None:
        order_by.append(distance.asc())
    if tsquery is None and distance is None:
        order_by.append(Place.name.asc())
    order_by.append(Place.id.asc())

    distance_column = distance.label("distance_m") if distance is not None else literal(None)
    stmt = (
        select(
            Place.id.label("id"),
            Place.name.label("name"),
            Place.site_name.label("site_name"),
            Place.primary_sport.label("primary_sport"),
            Place.sports.label("sports"),
            Place.type_name.label("type_name"),
            Place.type_famille.label("type_famille"),
            Place.city_name.label("city_name"),
            Place.postal_code.label("postal_code"),
            _lat_expr().label("lat"),
            _lon_expr().label("lon"),
            Place.access_free.label("access_free"),
            Place.nature.label("nature"),
            Place.wheelchair.label("wheelchair"),
            Place.equipment_count.label("equipment_count"),
            Place.equipment_breakdown.label("equipment_breakdown"),
            distance_column,
        )
        .where(*conditions)
        .order_by(*order_by)
        .offset((page - 1) * limit)
        .limit(limit)
    )
    rows = session.execute(stmt).mappings().all()
    items = [PlaceSummary.model_validate(dict(row)) for row in rows]
    return PlacePage(
        items=items,
        total=total,
        page=page,
        limit=limit,
        has_more=page * limit < total,
    )


def get_place(session: Session, place_id: int) -> PlaceDetail | None:
    row = session.execute(
        select(Place, _lat_expr().label("lat"), _lon_expr().label("lon")).where(
            Place.id == place_id, Place.is_active.is_(True)
        )
    ).first()
    if row is None:
        return None
    place, lat, lon = row
    sources = session.scalars(
        select(PlaceSource)
        .where(PlaceSource.place_id == place.id)
        .order_by(PlaceSource.source.asc(), PlaceSource.source_id.asc())
    ).all()
    return PlaceDetail(
        id=place.id,
        name=place.name,
        site_name=place.site_name,
        primary_sport=place.primary_sport,
        sports=list(place.sports or []),
        type_name=place.type_name,
        type_famille=place.type_famille,
        city_name=place.city_name,
        postal_code=place.postal_code,
        lat=lat,
        lon=lon,
        access_free=place.access_free,
        nature=place.nature,
        wheelchair=place.wheelchair,
        equipment_count=place.equipment_count,
        equipment_breakdown=dict(place.equipment_breakdown or {}),
        description=place.description,
        address=place.address,
        department_code=place.department_code,
        department_name=place.department_name,
        region_name=place.region_name,
        website=place.website,
        phone=place.phone,
        opening_hours=place.opening_hours,
        access_public=place.access_public,
        raw_activities=list(place.raw_activities or []),
        features=dict(place.features or {}),
        dimensions=dict(place.dimensions or {}),
        sources=[PlaceSourceOut.model_validate(source) for source in sources],
        updated_at=place.updated_at,
    )
