from datetime import date
from typing import Any
from uuid import uuid4

from geoalchemy2 import WKTElement
from sqlalchemy.orm import Session

from app.models.place import Place, PlaceSource

DATA_ES_URL = "https://equipements.sports.gouv.fr"


def _source_url(source: str, source_id: str) -> str:
    if source == "osm":
        return f"https://www.openstreetmap.org/{source_id}"
    return DATA_ES_URL


def insert_place(
    session: Session,
    *,
    name: str = "Terrain de football",
    lat: float = 45.764,
    lon: float = 4.8357,
    source: str | None = "data_es",
    source_id: str | None = None,
    source_licence: str = "Licence Ouverte / Etalab 2.0",
    **fields: Any,
) -> int:
    values: dict[str, Any] = {
        "name": name,
        "site_name": None,
        "primary_sport": "football",
        "sports": ["football"],
        "type_name": "Terrain de football",
        "type_famille": "Terrain de grands jeux",
        "nature": "exterieur",
        "city_name": "Lyon",
        "postal_code": "69001",
        "city_code": "69123",
        "department_code": "69",
        "department_name": "Rhône",
        "region_code": "84",
        "region_name": "Auvergne-Rhône-Alpes",
        "access_free": True,
        "features": {},
        "dimensions": {},
        "is_active": True,
    }
    values.update(fields)
    place = Place(
        **values,
        location=WKTElement(f"POINT({lon} {lat})", srid=4326),
    )
    session.add(place)
    session.flush()
    if source is not None:
        resolved_source_id = source_id or f"ES-{uuid4().hex}"
        session.add(
            PlaceSource(
                place_id=place.id,
                source=source,
                source_id=resolved_source_id,
                licence=source_licence,
                source_url=_source_url(source, resolved_source_id),
                contributed_fields=[],
            )
        )
        session.flush()
    return place.id


def insert_place_source(
    session: Session,
    place_id: int,
    *,
    source: str,
    source_id: str,
    licence: str | None = None,
    contributed_fields: list[str] | None = None,
    source_updated_at: date | None = None,
) -> int:
    if licence is None:
        licence = "ODbL 1.0" if source == "osm" else "Licence Ouverte / Etalab 2.0"
    link = PlaceSource(
        place_id=place_id,
        source=source,
        source_id=source_id,
        licence=licence,
        source_url=_source_url(source, source_id),
        contributed_fields=contributed_fields or [],
        source_updated_at=source_updated_at,
    )
    session.add(link)
    session.flush()
    return link.id
