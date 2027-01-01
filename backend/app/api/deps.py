import math
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Annotated, Literal

from fastapi import Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from app.domain.features import FEATURE_KEYS

BBox = tuple[float, float, float, float]


def get_session(request: Request) -> Iterator[Session]:
    session: Session = request.app.state.session_factory()
    try:
        yield session
    finally:
        session.close()


@dataclass(frozen=True)
class PlaceFilters:
    q: str | None = None
    city_code: str | None = None
    sports: tuple[str, ...] = ()
    type_famille: str | None = None
    access_free: bool | None = None
    nature: Literal["interieur", "exterieur"] | None = None
    wheelchair: bool | None = None
    features: tuple[str, ...] = ()
    lat: float | None = None
    lon: float | None = None
    radius_km: float | None = None
    bbox: BBox | None = None


def parse_bbox(value: str) -> BBox:
    parts = value.split(",")
    if len(parts) != 4:
        raise HTTPException(422, detail="Invalid bbox: expected minLon,minLat,maxLon,maxLat")
    try:
        min_lon, min_lat, max_lon, max_lat = (float(part) for part in parts)
    except ValueError as exc:
        raise HTTPException(
            422, detail="Invalid bbox: expected minLon,minLat,maxLon,maxLat"
        ) from exc
    if not all(math.isfinite(number) for number in (min_lon, min_lat, max_lon, max_lat)):
        raise HTTPException(422, detail="Invalid bbox: expected minLon,minLat,maxLon,maxLat")
    if not (-180 <= min_lon < max_lon <= 180 and -90 <= min_lat < max_lat <= 90):
        raise HTTPException(422, detail="Invalid bbox: expected minLon,minLat,maxLon,maxLat")
    return (min_lon, min_lat, max_lon, max_lat)


def parse_sports(sports: str | None, sport: str | None) -> tuple[str, ...]:
    keys: list[str] = []
    for raw in (sports, sport):
        if not raw:
            continue
        for key in raw.split(","):
            cleaned = key.strip()
            if cleaned and cleaned not in keys:
                keys.append(cleaned)
    return tuple(keys)


def parse_features(value: str | None) -> tuple[str, ...]:
    if value is None:
        return ()
    keys = [key.strip() for key in value.split(",") if key.strip()]
    for key in keys:
        if key not in FEATURE_KEYS:
            raise HTTPException(422, detail=f"Unknown feature: {key}")
    return tuple(keys)


def get_place_filters(
    q: Annotated[str | None, Query(max_length=100)] = None,
    city_code: str | None = None,
    sport: str | None = None,
    sports: str | None = None,
    type_famille: str | None = None,
    access_free: bool | None = None,
    nature: Literal["interieur", "exterieur"] | None = None,
    wheelchair: bool | None = None,
    features: str | None = None,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lon: Annotated[float | None, Query(ge=-180, le=180)] = None,
    radius_km: Annotated[float | None, Query(gt=0, le=50)] = None,
    bbox: str | None = None,
) -> PlaceFilters:
    cleaned_q = q.strip() if q is not None else None
    if cleaned_q == "":
        cleaned_q = None

    provided = (lat is not None, lon is not None, radius_km is not None)
    if any(provided) and not all(provided):
        raise HTTPException(422, detail="lat, lon and radius_km must be provided together")

    return PlaceFilters(
        q=cleaned_q,
        city_code=city_code or None,
        sports=parse_sports(sports, sport),
        type_famille=type_famille or None,
        access_free=access_free,
        nature=nature,
        wheelchair=wheelchair,
        features=parse_features(features),
        lat=lat,
        lon=lon,
        radius_km=radius_km,
        bbox=parse_bbox(bbox) if bbox is not None else None,
    )


PlaceFiltersDep = Annotated[PlaceFilters, Depends(get_place_filters)]


@dataclass(frozen=True)
class MapFilters:
    filters: PlaceFilters
    bbox: BBox
    zoom: int


def get_map_filters(
    filters: PlaceFiltersDep,
    bbox: Annotated[str, Query()],
    zoom: Annotated[int, Query(ge=3, le=20)],
) -> MapFilters:
    return MapFilters(filters=filters, bbox=parse_bbox(bbox), zoom=zoom)


MapFiltersDep = Annotated[MapFilters, Depends(get_map_filters)]
