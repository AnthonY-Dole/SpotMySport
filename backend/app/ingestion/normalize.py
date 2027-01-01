from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date
from typing import Any

from app.domain.features import extract_dimensions, extract_features
from app.domain.parsing import (
    clean_text,
    department_from_postcode,
    normalise_key,
    normalize_postal_code,
    parse_bool,
    parse_coordinates,
    parse_date,
    parse_nature,
    split_activities,
)
from app.domain.sports import bmx_hint, canonical_sports, osm_sports, street_workout_hint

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
_DATA_ES_REJECTED_FAMILIES = frozenset(
    {"site d activites aeriennes", "site d activites aquatiques et nautiques"}
)
_DATA_ES_REJECTED_TYPE_FRAGMENTS = (
    "randonnee",
    "peche",
    "embarquement",
    "speleolog",
    "canyon",
    "refuge de montagne",
    "via ferrata",
    "via corda",
    "chasse",
    "saut a l elastique",
    "pulka",
    "char a voile",
    "accrobranche",
    "course d orientation",
    "glisse aerotractee",
)
_DATA_ES_NATURE_ALLOWED_TYPES = frozenset(
    {"site d escalade en falaise", "site de blocs d escalade", "cascade de glace"}
)
_LEISURE_SPORT_FALLBACK: dict[str, tuple[str, str]] = {
    "swimming_pool": ("natation", "Natation"),
    "track": ("athletisme", "Athlétisme"),
    "skatepark": ("skatepark", "Skatepark"),
    "climbing": ("escalade", "Escalade"),
    "fitness_station": ("street_workout", "Street workout"),
    "sports_centre": ("multisports", "Multisports"),
    "sports_hall": ("multisports", "Multisports"),
}
_OUTDOOR_LEISURE = frozenset({"pitch", "stadium", "track", "skatepark", "fitness_station"})
_INDOOR_LEISURE = frozenset({"sports_hall"})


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
    source_ids: tuple[str, ...] = ()
    installation_id: str | None = None
    equipment_count: int = 1
    equipment_breakdown: dict[str, int] = field(default_factory=dict)
    route_geometry: str | None = None


def _is_rejected_data_es(type_famille: str | None, type_name: str | None) -> bool:
    famille_key = normalise_key(type_famille) if type_famille else ""
    type_key = normalise_key(type_name) if type_name else ""
    if famille_key in _DATA_ES_REJECTED_FAMILIES:
        return True
    if famille_key == "divers equipements sports de nature" and (
        type_key not in _DATA_ES_NATURE_ALLOWED_TYPES
    ):
        return True
    return any(fragment in type_key for fragment in _DATA_ES_REJECTED_TYPE_FRAGMENTS)


def _most_common(values: Sequence[Any]) -> Any:
    present = [value for value in values if value is not None]
    if not present:
        return None
    return Counter(present).most_common(1)[0][0]


def _merge_features(items: Sequence["NormalizedPlace"]) -> dict[str, Any]:
    merged: dict[str, Any] = {}
    for item in items:
        for key, value in item.features.items():
            if key not in merged:
                merged[key] = value
            elif isinstance(value, bool) and value:
                merged[key] = True
            elif isinstance(value, (int, float)) and isinstance(merged[key], (int, float)):
                merged[key] = max(merged[key], value)
    return merged


def aggregate_data_es_group(items: Sequence[NormalizedPlace]) -> NormalizedPlace:
    if not items:
        raise ValueError("Cannot aggregate an empty Data ES group")
    source_ids = tuple(
        dict.fromkeys(sid for item in items for sid in (item.source_ids or (item.source_id,)))
    )
    if len(items) == 1:
        item = items[0]
        label = item.type_name or item.type_famille or item.primary_sport
        return replace(
            item,
            source_ids=source_ids,
            equipment_count=1,
            equipment_breakdown={label: 1},
        )

    unique: list[NormalizedPlace] = []
    seen_equipment: set[tuple[str, int, int, str]] = set()
    for item in items:
        key = (
            normalise_key(item.name),
            round(item.lat * 100000),
            round(item.lon * 100000),
            normalise_key(item.type_name or ""),
        )
        if key not in seen_equipment:
            seen_equipment.add(key)
            unique.append(item)
    if len(unique) == 1:
        items = unique[:1]
    site_name = _most_common([item.site_name for item in unique])
    sports: list[str] = []
    raw_activities: list[str] = []
    for item in unique:
        for sport in item.sports:
            if sport not in sports:
                sports.append(sport)
        for activity in item.raw_activities:
            if activity not in raw_activities:
                raw_activities.append(activity)
    breakdown = Counter(
        item.type_name or item.type_famille or item.primary_sport or "autre" for item in unique
    )
    primary_sport = _most_common([item.primary_sport for item in unique]) or sports[0]
    updated_dates = [item.source_updated_at for item in items if item.source_updated_at is not None]
    first = items[0]
    return replace(
        first,
        source_id=first.source_id,
        source_ids=source_ids,
        source_updated_at=max(updated_dates) if updated_dates else None,
        name=site_name or _most_common([item.name for item in unique]) or first.name,
        site_name=site_name,
        primary_sport=primary_sport if primary_sport in sports else sports[0],
        sports=tuple(sports),
        raw_activities=tuple(raw_activities),
        type_name=_most_common([item.type_name for item in unique]),
        type_famille=_most_common([item.type_famille for item in unique]),
        nature=_most_common([item.nature for item in unique]),
        address=_most_common([item.address for item in unique]),
        postal_code=_most_common([item.postal_code for item in unique]),
        city_name=_most_common([item.city_name for item in unique]),
        city_code=_most_common([item.city_code for item in unique]),
        department_code=_most_common([item.department_code for item in unique]),
        department_name=_most_common([item.department_name for item in unique]),
        region_code=_most_common([item.region_code for item in unique]),
        region_name=_most_common([item.region_name for item in unique]),
        lat=sum(item.lat for item in unique) / len(unique),
        lon=sum(item.lon for item in unique) / len(unique),
        access_free=_most_common([item.access_free for item in unique]),
        access_public=_most_common([item.access_public for item in unique]),
        wheelchair=_most_common([item.wheelchair for item in unique]),
        website=_most_common([item.website for item in unique]),
        phone=_most_common([item.phone for item in unique]),
        opening_hours=_most_common([item.opening_hours for item in unique]),
        description=_most_common([item.description for item in unique]),
        features=_merge_features(unique),
        dimensions=next((item.dimensions for item in unique if item.dimensions), {}),
        is_active=any(item.is_active for item in items),
        equipment_count=len(unique),
        equipment_breakdown=dict(sorted(breakdown.items())),
    )


def normalize_data_es_row(row: Mapping[str, str]) -> NormalizedPlace | None:
    source_id = clean_text(row.get("equip_numero"))
    if source_id is None:
        return None
    type_famille = clean_text(row.get("equip_type_famille"))
    type_name = clean_text(row.get("equip_type_name"))
    if _is_rejected_data_es(type_famille, type_name):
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
    mapping_activities = list(raw_activities)
    if street_workout_hint(row.get("equip_nom"), row.get("inst_nom"), row.get("equip_obs")):
        mapping_activities.insert(0, "Street workout")
    if bmx_hint(
        row.get("equip_nom"),
        row.get("inst_nom"),
        row.get("equip_obs"),
        type_famille,
        type_name,
    ):
        mapping_activities.insert(0, "BMX")
    primary_sport, sports = canonical_sports(mapping_activities, type_famille, type_name)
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
        postal_code=normalize_postal_code(row.get("inst_cp")),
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
        source_ids=(source_id,),
        installation_id=clean_text(row.get("inst_numero")),
        equipment_count=1,
        equipment_breakdown={type_name or type_famille or primary_sport: 1},
    )


def _tag_value(value: object) -> str | None:
    if value is None or isinstance(value, (dict, list)):
        return None
    return clean_text(str(value))


def _geometry_line(geometry: object) -> list[tuple[float, float]]:
    line: list[tuple[float, float]] = []
    for point in geometry if isinstance(geometry, list) else ():
        if not isinstance(point, Mapping):
            continue
        pair = parse_coordinates(
            None,
            str(point.get("lon")) if point.get("lon") is not None else None,
            str(point.get("lat")) if point.get("lat") is not None else None,
        )
        if pair is None or (line and line[-1] == pair):
            continue
        line.append(pair)
    return line if len(line) >= 2 else []


def _mtb_trail_place(
    tags: Mapping[str, Any],
    name: str,
    source_id: str,
    lines: list[list[tuple[float, float]]],
    type_name: str,
    department_code: str | None,
) -> NormalizedPlace | None:
    def tag(key: str) -> str | None:
        return _tag_value(tags.get(key))

    def lower_tag(key: str) -> str | None:
        value = tag(key)
        return value.lower() if value is not None else None

    if lower_tag("access") in {"no", "private"}:
        return None
    points = [pair for line in lines for pair in line]
    lat = sum(pair[0] for pair in points) / len(points)
    lon = sum(pair[1] for pair in points) / len(points)
    wkt = (
        "MULTILINESTRING("
        + ",".join("(" + ",".join(f"{pair[1]} {pair[0]}" for pair in line) + ")" for line in lines)
        + ")"
    )
    fee = lower_tag("fee")
    access_free = fee != "yes"
    access = lower_tag("access")
    if access in {"no", "private"}:
        access_public: bool | None = False
    elif access in {"yes", "permissive", "designated"}:
        access_public = True
    else:
        access_public = None
    wheelchair_tag = lower_tag("wheelchair")
    wheelchair = True if wheelchair_tag == "yes" else False if wheelchair_tag == "no" else None
    return NormalizedPlace(
        source="osm",
        source_id=source_id,
        source_updated_at=None,
        name=name,
        site_name=None,
        description=tag("description"),
        primary_sport="vtt",
        sports=("vtt",),
        type_name=type_name,
        type_famille="Sentier VTT",
        nature="exterieur",
        address=None,
        postal_code=None,
        city_name=None,
        city_code=None,
        department_code=department_code,
        department_name=None,
        region_code=None,
        region_name=None,
        lat=lat,
        lon=lon,
        access_free=access_free,
        access_public=access_public,
        wheelchair=wheelchair,
        website=tag("website"),
        phone=None,
        opening_hours=tag("opening_hours"),
        features={},
        dimensions={},
        raw_activities=("mtb",),
        is_active=True,
        source_ids=(source_id,),
        equipment_count=1,
        equipment_breakdown={type_name: 1},
        route_geometry=wkt,
    )


def _normalize_mtb_trail(
    element: Mapping[str, Any],
    tags: Mapping[str, Any],
    name: str | None,
    element_type: str,
    element_id: object,
    department_code: str | None,
) -> NormalizedPlace | None:
    if name is None:
        return None
    lines: list[list[tuple[float, float]]] = []
    raw_members = element.get("members")
    for member in raw_members if isinstance(raw_members, list) else ():
        if not isinstance(member, Mapping) or _tag_value(member.get("type")) != "way":
            continue
        line = _geometry_line(member.get("geometry"))
        if line:
            lines.append(line)
    if not lines:
        return None
    return _mtb_trail_place(
        tags,
        name,
        f"{element_type}/{element_id}",
        lines,
        "Circuit VTT",
        department_code,
    )


def _normalize_mtb_way(
    element: Mapping[str, Any],
    tags: Mapping[str, Any],
    name: str | None,
    element_id: object,
    department_code: str | None,
) -> NormalizedPlace | None:
    def tag(key: str) -> str | None:
        return _tag_value(tags.get(key))

    def lower_tag(key: str) -> str | None:
        value = tag(key)
        return value.lower() if value is not None else None

    if lower_tag("highway") not in {"path", "track"}:
        return None
    if lower_tag("bicycle") in {"no", "private"}:
        return None
    has_mtb = lower_tag("mtb") in {"yes", "designated"} or tag("mtb:scale") is not None
    if not has_mtb:
        return None
    line = _geometry_line(element.get("geometry"))
    if not line:
        return None
    if name is None:
        ref = tag("ref")
        name = f"Sentier VTT {ref}" if ref is not None else "Sentier VTT"
    return _mtb_trail_place(
        tags,
        name,
        f"way/{element_id}",
        [line],
        "Sentier VTT",
        department_code,
    )


def normalize_osm_element(
    element: Mapping[str, Any], department_code: str | None = None
) -> NormalizedPlace | None:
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

    if element_type == "relation" and lower_tag("route") == "mtb":
        return _normalize_mtb_trail(element, tags, name, element_type, element_id, department_code)

    if element_type == "way":
        way_trail = _normalize_mtb_way(element, tags, name, element_id, department_code)
        if way_trail is not None:
            return way_trail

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
    if leisure not in LEISURE_TYPE_FAMILLE:
        return None
    if lower_tag("access") in {"no", "private"}:
        return None
    if lower_tag("route") is not None or lower_tag("tourism") in {
        "attraction",
        "viewpoint",
        "information",
    }:
        return None
    type_famille = LEISURE_TYPE_FAMILLE[leisure]
    tags_text = {key: _tag_value(value) or "" for key, value in tags.items()}
    primary_sport, sports, raw_activities = osm_sports(tags_text)
    sport_tokens = {
        token.strip().lower() for token in tags_text.get("sport", "").split(";") if token.strip()
    }
    if (
        "bmx" in sport_tokens
        or lower_tag("cycling") == "pump_track"
        or lower_tag("track") == "pump_track"
    ):
        primary_sport = "bmx"
        sports = ["bmx"] + [sport for sport in sports if sport not in {"bmx", "cyclisme", "autre"}]
    elif primary_sport == "autre":
        fallback = _LEISURE_SPORT_FALLBACK.get(leisure)
        if fallback is None:
            return None
        primary_sport = fallback[0]
        sports = [fallback[0]]
        raw_activities = [fallback[1]]
    if leisure == "fitness_station":
        primary_sport = "street_workout"
        sports = ["street_workout"] + [
            sport for sport in sports if sport not in {"street_workout", "fitness"}
        ]

    indoor_tokens = {
        value for value in (lower_tag("indoor"), lower_tag("location")) if value is not None
    }
    if "yes" in indoor_tokens or "indoor" in indoor_tokens:
        nature: str | None = "interieur"
    elif "no" in indoor_tokens or "outdoor" in indoor_tokens or leisure in _OUTDOOR_LEISURE:
        nature = "exterieur"
    elif leisure in _INDOOR_LEISURE:
        nature = "interieur"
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

    postal_code = normalize_postal_code(tag("addr:postcode"))
    source_id = f"{element_type}/{element_id}"
    return NormalizedPlace(
        source="osm",
        source_id=source_id,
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
        source_ids=(source_id,),
        equipment_count=1,
        equipment_breakdown={leisure or primary_sport: 1},
    )
