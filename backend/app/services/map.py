import json
import math
from dataclasses import replace
from typing import Any

from sqlalchemy import cast, func, select
from sqlalchemy.orm import Session

from app.api.deps import MapFilters
from app.config import get_settings
from app.models.place import Place
from app.services.places import _GEOGRAPHY, _build_conditions, _lat_expr, _lon_expr

MAP_CACHE_CONTROL = "public, max-age=60"
CLUSTER_ZOOM_OFFSET = 1


def grid_cell_size(zoom: int) -> float:
    return float(360.0 / (2**zoom))


def cell_index(lon: float, lat: float, zoom: int) -> tuple[int, int]:
    cell = grid_cell_size(zoom)
    return math.floor(lon / cell), math.floor(lat / cell)


def cell_bounds(ix: int, iy: int, zoom: int) -> tuple[float, float, float, float]:
    cell = grid_cell_size(zoom)
    return ix * cell, iy * cell, (ix + 1) * cell, (iy + 1) * cell


def build_map_feature_collection(session: Session, map_filters: MapFilters) -> dict[str, Any]:
    base_conditions, _, _ = _build_conditions(replace(map_filters.filters, bbox=None))
    min_lon, min_lat, max_lon, max_lat = map_filters.bbox
    envelope = func.ST_MakeEnvelope(min_lon, min_lat, max_lon, max_lat, 4326)
    conditions = [
        *base_conditions,
        Place.route_geometry.is_(None),
        Place.location.op("&&")(cast(envelope, _GEOGRAPHY)),
    ]

    settings = get_settings()
    always_cluster = map_filters.zoom < settings.map_cluster_max_zoom
    total = (
        0
        if always_cluster
        else (session.scalar(select(func.count()).select_from(Place).where(*conditions)) or 0)
    )

    features: list[dict[str, Any]] = []
    if always_cluster or total > settings.map_max_features:
        cell_zoom = map_filters.zoom + CLUSTER_ZOOM_OFFSET
        cell = grid_cell_size(cell_zoom)
        ix_column = func.floor(_lon_expr() / cell)
        iy_column = func.floor(_lat_expr() / cell)
        primary_column = func.min(Place.primary_sport)
        rows = session.execute(
            select(
                ix_column.label("ix"),
                iy_column.label("iy"),
                func.count().label("count"),
                primary_column.label("primary_sport"),
                func.avg(_lon_expr()).label("lon"),
                func.avg(_lat_expr()).label("lat"),
            )
            .where(*conditions)
            .group_by(ix_column, iy_column)
            .order_by(ix_column, iy_column)
        ).all()
        for ix, iy, count, primary_sport, lon, lat in rows:
            total += int(count)
            ix_value = int(ix)
            iy_value = int(iy)
            features.append(
                {
                    "type": "Feature",
                    "geometry": {
                        "type": "Point",
                        # Centroid of the visible points keeps the cluster inside the viewport bbox.
                        "coordinates": [float(lon), float(lat)],
                    },
                    "properties": {
                        "kind": "cluster",
                        "count": int(count),
                        "cell": f"{ix_value}:{iy_value}",
                        "primary_sport": primary_sport,
                        "cell_bounds": list(cell_bounds(ix_value, iy_value, cell_zoom)),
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
        for place_row in place_rows:
            features.append(
                {
                    "type": "Feature",
                    "geometry": {
                        "type": "Point",
                        "coordinates": [float(place_row.lon), float(place_row.lat)],
                    },
                    "properties": {
                        "kind": "place",
                        "id": place_row.id,
                        "name": place_row.name,
                        "primary_sport": place_row.primary_sport,
                        "type_famille": place_row.type_famille,
                        "access_free": place_row.access_free,
                        "nature": place_row.nature,
                        "city_name": place_row.city_name,
                    },
                }
            )

    if map_filters.zoom >= settings.map_cluster_max_zoom:
        tolerance = max(0.00002, (max_lon - min_lon) / (256 * 2**map_filters.zoom))
        # Simplify turns a single-part MultiLineString into LineString; restore MultiLineString.
        trail_expression = func.ST_AsGeoJSON(
            func.ST_Multi(func.ST_SimplifyPreserveTopology(Place.route_geometry, tolerance))
        ).label("trail")
        trail_rows = session.execute(
            select(
                Place.id,
                Place.name,
                Place.primary_sport,
                Place.type_famille,
                Place.access_free,
                Place.nature,
                Place.city_name,
                trail_expression,
            )
            .where(
                *base_conditions,
                Place.route_geometry.is_not(None),
                func.ST_Intersects(Place.route_geometry, envelope),
            )
            .order_by(Place.id.asc())
            .limit(settings.map_max_features)
        ).all()
        for trail_row in trail_rows:
            features.append(
                {
                    "type": "Feature",
                    "geometry": json.loads(trail_row.trail),
                    "properties": {
                        "kind": "trail",
                        "id": trail_row.id,
                        "name": trail_row.name,
                        "primary_sport": trail_row.primary_sport,
                        "type_famille": trail_row.type_famille,
                        "access_free": trail_row.access_free,
                        "nature": trail_row.nature,
                        "city_name": trail_row.city_name,
                    },
                }
            )

    return {"type": "FeatureCollection", "features": features}
