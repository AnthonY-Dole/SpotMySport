from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from typing import Any

from app.domain.features import extract_dimensions, extract_features
from app.domain.parsing import (
    clean_text,
    parse_bool,
    parse_coordinates,
    parse_date,
    parse_nature,
    split_activities,
)
from app.domain.sports import canonical_sports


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
