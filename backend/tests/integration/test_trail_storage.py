from dataclasses import replace
from typing import Any

from sqlalchemy import func, select

from app.ingestion.apply import apply_osm_place
from app.ingestion.normalize import normalize_osm_element
from app.models import Place, PlaceSource


def _trail_element() -> dict[str, Any]:
    return {
        "type": "relation",
        "id": 9100,
        "tags": {"type": "route", "route": "mtb", "name": "Boucle test"},
        "members": [
            {
                "type": "way",
                "geometry": [
                    {"lat": 45.0, "lon": 4.0},
                    {"lat": 45.1, "lon": 4.1},
                    {"lat": 45.2, "lon": 4.2},
                    {"lat": 45.3, "lon": 4.3},
                ],
            },
        ],
    }


def test_apply_osm_trail_simplifies_stores_and_clears_geometry(db_session: Any) -> None:
    item = normalize_osm_element(_trail_element(), department_code="69")
    assert item is not None and item.route_geometry is not None
    assert apply_osm_place(db_session, item) == "created"
    db_session.commit()
    db_session.expire_all()
    place = db_session.scalar(
        select(Place).join(PlaceSource).where(PlaceSource.source_id == "relation/9100")
    )
    assert place is not None
    geom_type, npoints = db_session.execute(
        select(
            func.ST_GeometryType(Place.route_geometry), func.ST_NPoints(Place.route_geometry)
        ).where(Place.id == place.id)
    ).one()
    assert geom_type == "ST_MultiLineString"
    assert npoints == 2

    cleared = replace(item, route_geometry=None)
    assert apply_osm_place(db_session, cleared) == "updated"
    db_session.commit()
    db_session.expire_all()
    assert db_session.scalar(select(Place.route_geometry).where(Place.id == place.id)) is None
