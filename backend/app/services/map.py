import math
from typing import Any

from sqlalchemy import cast, func, select
from sqlalchemy.orm import Session

from app.api.deps import MapFilters
from app.config import get_settings
from app.models.place import Place
from app.services.places import _GEOGRAPHY, _build_conditions, _lat_expr, _lon_expr

MAP_CACHE_CONTROL = "public, max-age=60"


def grid_cell_size(zoom: int) -> float:
    return float(360.0 / (2**zoom))


def cell_index(lon: float, lat: float, zoom: int) -> tuple[int, int]:
    cell = grid_cell_size(zoom)
    return math.floor(lon / cell), math.floor(lat / cell)


def cell_bounds(ix: int, iy: int, zoom: int) -> tuple[float, float, float, float]:
    cell = grid_cell_size(zoom)
    return ix * cell, iy * cell, (ix + 1) * cell, (iy + 1) * cell


def build_map_feature_collection(session: Session, map_filters: MapFilters) -> dict[str, Any]:
    conditions, _, _ = _build_conditions(map_filters.filters)
    min_lon, min_lat, max_lon, max_lat = map_filters.bbox
    envelope = func.ST_MakeEnvelope(min_lon, min_lat, max_lon, max_lat, 4326)
    conditions.append(Place.location.op("&&")(cast(envelope, _GEOGRAPHY)))

    settings = get_settings()
    total = session.scalar(select(func.count()).select_from(Place).where(*conditions)) or 0

    features: list[dict[str, Any]] = []
    if map_filters.zoom < settings.map_cluster_max_zoom or total > settings.map_max_features:
        cell = grid_cell_size(map_filters.zoom)
        ix_column = func.floor(_lon_expr() / cell)
        iy_column = func.floor(_lat_expr() / cell)
        primary_column = func.mode().within_group(Place.primary_sport)
        rows = session.execute(
            select(
                ix_column.label("ix"),
                iy_column.label("iy"),
                func.count().label("count"),
                primary_column.label("primary_sport"),
            )
            .where(*conditions)
            .group_by(ix_column, iy_column)
            .order_by(ix_column, iy_column)
        ).all()
        for ix, iy, count, primary_sport in rows:
            ix_value = int(ix)
            iy_value = int(iy)
            features.append(
                {
                    "type": "Feature",
                    "geometry": {
                        "type": "Point",
                        "coordinates": [(ix_value + 0.5) * cell, (iy_value + 0.5) * cell],
                    },
                    "properties": {
                        "kind": "cluster",
                        "count": int(count),
                        "cell": f"{ix_value}:{iy_value}",
                        "primary_sport": primary_sport,
                        "cell_bounds": list(cell_bounds(ix_value, iy_value, map_filters.zoom)),
                    },
                }
            )
    else:
        place_rows = session.execute(
            select(
                Place.id,
                Place.name,
                Place.primary_sport,
                Place.type_famille,
                Place.access_free,
                Place.nature,
                Place.city_name,
                _lon_expr().label("lon"),
                _lat_expr().label("lat"),
            )
            .where(*conditions)
            .order_by(Place.id.asc())
            .limit(settings.map_max_features)
        ).all()
        for row in place_rows:
            features.append(
                {
                    "type": "Feature",
                    "geometry": {
                        "type": "Point",
                        "coordinates": [float(row.lon), float(row.lat)],
                    },
                    "properties": {
                        "kind": "place",
                        "id": row.id,
                        "name": row.name,
                        "primary_sport": row.primary_sport,
                        "type_famille": row.type_famille,
                        "access_free": row.access_free,
                        "nature": row.nature,
                        "city_name": row.city_name,
                    },
                }
            )

    return {"type": "FeatureCollection", "features": features}
