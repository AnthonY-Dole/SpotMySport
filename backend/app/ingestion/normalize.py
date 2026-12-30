from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from typing import Any

from app.domain.features import extract_dimensions, extract_features
from app.domain.parsing import (
    clean_text,
    department_from_postcode,
    parse_bool,
    parse_coordinates,
    parse_date,
    parse_nature,
    split_activities,
)
from app.domain.sports import canonical_sports, osm_sports

LEISURE_TYPE_FAMILLE: dict[str, str] = {
    "pitch": "Terrain de sports",
    "sports_centre": "Complexe sportif",
    "sports_hall": "Salle multisports",
    "stadium": "Stade",
    "swimming_pool": "Piscine",
    "track": "Piste d'athlétisme",
    "fitness_station": "Parcours de fitness",
    "skatepark": "Skatepark",
    "climbing": "Structure d'escalade",
}

_OSM_TYPES = frozenset({"node", "way", "relation"})


@dataclass(frozen=True)
class NormalizedPlace:
    source: str
    source_id: str
    source_updated_at: date | None
    name: str
    site_name: str | None
    description: str | None
    primary_sport: str
    sports: tuple[str, ...]
    type_name: str | None
    type_famille: str | None
    nature: str | None
    address: str | None
    postal_code: str | None
    city_name: str | None
    city_code: str | None
    department_code: str | None
    department_name: str | None
    region_code: str | None
    region_name: str | None
    lat: float
    lon: float
    access_free: bool | None
    access_public: bool | None
    wheelchair: bool | None
    website: str | None
    phone: str | None
    opening_hours: str | None
    features: dict[str, Any]
    dimensions: dict[str, Any]
    raw_activities: tuple[str, ...]
    is_active: bool


def normalize_data_es_row(row: Mapping[str, str]) -> NormalizedPlace | None:
    source_id = clean_text(row.get("equip_numero"))
    if source_id is None:
        return None
    name = clean_text(row.get("equip_nom")) or clean_text(row.get("inst_nom"))
    if name is None:
        return None
    coordinates = parse_coordinates(
        row.get("equip_coordonnees"), row.get("equip_x"), row.get("equip_y")
    )
    if coordinates is None:
        return None
    lat, lon = coordinates
    raw_activities = split_activities(row.get("aps_name"))
    type_famille = clean_text(row.get("equip_type_famille"))
    type_name = clean_text(row.get("equip_type_name"))
    primary_sport, sports = canonical_sports(raw_activities, type_famille, type_name)
    return NormalizedPlace(
        source="data_es",
        source_id=source_id,
        source_updated_at=parse_date(row.get("equip_maj_date")),
        name=name,
        site_name=clean_text(row.get("inst_nom")),
        description=None,
        primary_sport=primary_sport,
        sports=tuple(sports),
        type_name=type_name,
        type_famille=type_famille,
        nature=parse_nature(row.get("equip_nature")),
        address=clean_text(row.get("inst_adresse")),
        postal_code=clean_text(row.get("inst_cp")),
        city_name=clean_text(row.get("new_name")),
        city_code=clean_text(row.get("new_code")),
        department_code=clean_text(row.get("dep_code")),
        department_name=clean_text(row.get("dep_nom")),
        region_code=clean_text(row.get("reg_code")),
        region_name=clean_text(row.get("reg_nom")),
        lat=lat,
        lon=lon,
        access_free=parse_bool(row.get("equip_acc_libre")),
        access_public=parse_bool(row.get("equip_ouv_public_bool")),
        wheelchair=parse_bool(row.get("equip_acces_handi_mobilite")),
        website=clean_text(row.get("equip_url")),
        phone=None,
        opening_hours=None,
        features=extract_features(row),
        dimensions=extract_dimensions(row),
        raw_activities=tuple(raw_activities),
        is_active=parse_bool(row.get("equip_hs_bool")) is not True,
    )


def _tag_value(value: object) -> str | None:
    if value is None or isinstance(value, (dict, list)):
        return None
    return clean_text(str(value))


def normalize_osm_element(element: Mapping[str, Any]) -> NormalizedPlace | None:
    element_type = _tag_value(element.get("type"))
    element_id = element.get("id")
    if element_type not in _OSM_TYPES or element_id is None:
        return None
    raw_tags = element.get("tags")
    if not isinstance(raw_tags, Mapping):
        return None
    tags = {str(key): value for key, value in raw_tags.items()}

    def tag(key: str) -> str | None:
        return _tag_value(tags.get(key))

    def lower_tag(key: str) -> str | None:
        value = tag(key)
        return value.lower() if value is not None else None

    name = tag("name")
    if name is None:
        return None

    if element_type == "node":
        raw_lat, raw_lon = element.get("lat"), element.get("lon")
    else:
        center = element.get("center")
        if isinstance(center, Mapping):
            raw_lat, raw_lon = center.get("lat"), center.get("lon")
        else:
            raw_lat, raw_lon = None, None
    coordinates = parse_coordinates(
        None,
        str(raw_lon) if raw_lon is not None else None,
        str(raw_lat) if raw_lat is not None else None,
    )
    if coordinates is None:
        return None
    lat, lon = coordinates

    leisure = lower_tag("leisure")
    type_famille = LEISURE_TYPE_FAMILLE.get(leisure) if leisure else None
    tags_text = {key: _tag_value(value) or "" for key, value in tags.items()}
    primary_sport, sports, raw_activities = osm_sports(tags_text)
    if type_famille is None and primary_sport == "autre":
        return None

    indoor_tokens = {
        value for value in (lower_tag("indoor"), lower_tag("location")) if value is not None
    }
    if "yes" in indoor_tokens or "indoor" in indoor_tokens:
        nature: str | None = "interieur"
    elif "no" in indoor_tokens or "outdoor" in indoor_tokens:
        nature = "exterieur"
    else:
        nature = None

    address_parts = [part for part in (tag("addr:housenumber"), tag("addr:street")) if part]
    address = " ".join(address_parts) if address_parts else None

    fee = lower_tag("fee")
    access_free = True if fee == "no" else False if fee == "yes" else None
    access = lower_tag("access")
    if access in {"no", "private"}:
        access_public: bool | None = False
    elif access in {"yes", "permissive", "designated"}:
        access_public = True
    else:
        access_public = None
    wheelchair_tag = lower_tag("wheelchair")
    wheelchair = True if wheelchair_tag == "yes" else False if wheelchair_tag == "no" else None

    postal_code = tag("addr:postcode")
    return NormalizedPlace(
        source="osm",
        source_id=f"{element_type}/{element_id}",
        source_updated_at=None,
        name=name,
        site_name=None,
        description=tag("description"),
        primary_sport=primary_sport,
        sports=tuple(sports),
        type_name=leisure,
        type_famille=type_famille,
        nature=nature,
        address=address,
        postal_code=postal_code,
        city_name=tag("addr:city"),
        city_code=None,
        department_code=department_from_postcode(postal_code),
        department_name=None,
        region_code=None,
        region_name=None,
        lat=lat,
        lon=lon,
        access_free=access_free,
        access_public=access_public,
        wheelchair=wheelchair,
        website=tag("website"),
        phone=tag("phone"),
        opening_hours=tag("opening_hours"),
        features={},
        dimensions={},
        raw_activities=tuple(raw_activities),
        is_active=True,
    )
