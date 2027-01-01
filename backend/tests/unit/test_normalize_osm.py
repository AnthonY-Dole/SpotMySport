from typing import Any

import pytest

from app.ingestion.apply import _pick_nearest_city
from app.ingestion.normalize import normalize_osm_element


def test_normalize_pitch_node_with_sport() -> None:
    element: dict[str, Any] = {
        "type": "node",
        "id": 1,
        "lat": 45.75,
        "lon": 4.85,
        "tags": {
            "leisure": "pitch",
            "sport": "soccer",
            "name": "Stade Municipal",
            "fee": "no",
            "wheelchair": "limited",
            "addr:housenumber": "12",
            "addr:street": "Rue du Stade",
            "addr:postcode": "69001",
            "addr:city": "Lyon",
            "website": "https://example.org",
            "opening_hours": "Mo-Fr 08:00-20:00",
        },
    }
    item = normalize_osm_element(element)
    assert item is not None
    assert item.source == "osm"
    assert item.source_id == "node/1"
    assert item.name == "Stade Municipal"
    assert item.site_name is None
    assert item.primary_sport == "football"
    assert item.sports == ("football",)
    assert item.raw_activities == ("soccer",)
    assert item.type_name == "pitch"
    assert item.type_famille == "Terrain de sports"
    assert item.nature == "exterieur"
    assert item.lat == 45.75
    assert item.lon == 4.85
    assert item.access_free is True
    assert item.wheelchair is None
    assert item.address == "12 Rue du Stade"
    assert item.postal_code == "69001"
    assert item.city_name == "Lyon"
    assert item.city_code is None
    assert item.department_code == "69"
    assert item.region_code is None
    assert item.region_name is None
    assert item.website == "https://example.org"
    assert item.phone is None
    assert item.opening_hours == "Mo-Fr 08:00-20:00"
    assert item.description is None
    assert item.features == {}
    assert item.dimensions == {}
    assert item.is_active is True
    assert item.source_updated_at is None


def test_normalize_way_uses_center_and_leisure_mapping() -> None:
    element: dict[str, Any] = {
        "type": "way",
        "id": 42,
        "center": {"lat": 45.7, "lon": 4.8},
        "tags": {"leisure": "skatepark", "name": "Skate Park"},
    }
    item = normalize_osm_element(element)
    assert item is not None
    assert item.source_id == "way/42"
    assert item.lat == 45.7
    assert item.lon == 4.8
    assert item.type_famille == "Skatepark"
    assert item.primary_sport == "skatepark"
    assert item.sports == ("skatepark",)


def test_normalize_fitness_station_as_street_workout() -> None:
    element: dict[str, Any] = {
        "type": "way",
        "id": 43,
        "center": {"lat": 43.7017, "lon": 7.1630},
        "tags": {
            "leisure": "fitness_station",
            "sport": "fitness",
            "name": "Parc des Constellations",
        },
    }
    item = normalize_osm_element(element)
    assert item is not None
    assert item.primary_sport == "street_workout"
    assert item.sports == ("street_workout",)


def test_normalize_relation_and_indoor_access_fields() -> None:
    element: dict[str, Any] = {
        "type": "relation",
        "id": 7,
        "center": {"lat": 48.85, "lon": 2.35},
        "tags": {
            "leisure": "sports_centre",
            "sport": "swimming;fitness",
            "name": "Centre Aquatique",
            "indoor": "yes",
            "access": "public",
            "fee": "yes",
            "wheelchair": "yes",
            "phone": "+33 1 23 45 67 89",
            "description": "Centre récent",
            "addr:city": "Paris",
            "addr:postcode": "75001",
        },
    }
    item = normalize_osm_element(element)
    assert item is not None
    assert item.source_id == "relation/7"
    assert item.primary_sport == "natation"
    assert item.sports == ("natation", "fitness")
    assert item.raw_activities == ("swimming", "fitness")
    assert item.type_famille == "Complexe sportif"
    assert item.nature == "interieur"
    assert item.access_free is False
    assert item.access_public is None
    assert item.wheelchair is True
    assert item.phone == "+33 1 23 45 67 89"
    assert item.description == "Centre récent"
    assert item.address is None
    assert item.department_code == "75"


def test_normalize_explicit_indoor_tag_overrides_outdoor_leisure() -> None:
    element: dict[str, Any] = {
        "type": "node",
        "id": 11,
        "lat": 45.75,
        "lon": 4.85,
        "tags": {
            "leisure": "pitch",
            "sport": "tennis",
            "name": "Court couvert",
            "indoor": "yes",
        },
    }
    item = normalize_osm_element(element)
    assert item is not None
    assert item.nature == "interieur"


def test_normalize_sports_hall_defaults_to_indoor() -> None:
    element: dict[str, Any] = {
        "type": "node",
        "id": 12,
        "lat": 45.75,
        "lon": 4.85,
        "tags": {"leisure": "sports_hall", "sport": "basketball", "name": "Gymnase"},
    }
    item = normalize_osm_element(element)
    assert item is not None
    assert item.nature == "interieur"


def test_normalize_skips_unnamed_element() -> None:
    element: dict[str, Any] = {
        "type": "node",
        "id": 1,
        "lat": 45.75,
        "lon": 4.85,
        "tags": {"leisure": "pitch", "sport": "soccer"},
    }
    assert normalize_osm_element(element) is None


def test_normalize_skips_sport_only_without_mapped_sport() -> None:
    element: dict[str, Any] = {
        "type": "node",
        "id": 2,
        "lat": 45.75,
        "lon": 4.85,
        "tags": {"sport": "bowling", "name": "Bowling"},
    }
    assert normalize_osm_element(element) is None


def test_normalize_skips_leisure_park_without_mapped_sport() -> None:
    element: dict[str, Any] = {
        "type": "node",
        "id": 3,
        "lat": 45.75,
        "lon": 4.85,
        "tags": {"leisure": "park", "name": "Parc"},
    }
    assert normalize_osm_element(element) is None


def test_normalize_skips_missing_or_invalid_coordinates() -> None:
    no_center: dict[str, Any] = {
        "type": "way",
        "id": 3,
        "tags": {"leisure": "pitch", "sport": "soccer", "name": "Terrain"},
    }
    invalid: dict[str, Any] = {
        "type": "node",
        "id": 4,
        "lat": 200.0,
        "lon": 4.85,
        "tags": {"leisure": "pitch", "sport": "soccer", "name": "Terrain"},
    }
    assert normalize_osm_element(no_center) is None
    assert normalize_osm_element(invalid) is None


def test_normalize_rejects_unsupported_and_non_physical_elements() -> None:
    elements: list[dict[str, Any]] = [
        {
            "type": "node",
            "id": 5,
            "lat": 43.3,
            "lon": 5.4,
            "tags": {"leisure": "pitch", "name": "Terrain"},
        },
        {
            "type": "node",
            "id": 6,
            "lat": 43.3,
            "lon": 5.4,
            "tags": {"leisure": "pitch", "sport": "hiking", "name": "Randonnée"},
        },
        {
            "type": "node",
            "id": 7,
            "lat": 43.3,
            "lon": 5.4,
            "tags": {"leisure": "pitch", "sport": "soccer", "access": "private", "name": "Privé"},
        },
        {
            "type": "node",
            "id": 8,
            "lat": 43.3,
            "lon": 5.4,
            "tags": {"sport": "soccer", "name": "Terrain sans équipement"},
        },
    ]
    assert all(normalize_osm_element(element) is None for element in elements)


def test_normalize_mtb_trail_relation_with_geometry_and_bmx_priority() -> None:
    element: dict[str, Any] = {
        "type": "relation",
        "id": 9001,
        "tags": {
            "type": "route",
            "route": "mtb",
            "name": "Circuit de la Croix",
            "sport": "bmx",
            "fee": "yes",
            "access": "yes",
            "website": "https://trail.example",
            "description": "Boucle",
            "opening_hours": "24/7",
        },
        "members": [
            {
                "type": "way",
                "ref": 1,
                "geometry": [
                    {"lat": 45.1, "lon": 6.1},
                    {"lat": 45.1, "lon": 6.1},
                    {"lat": 45.2, "lon": 6.2},
                ],
            },
            {
                "type": "way",
                "ref": 2,
                "geometry": [
                    {"lat": 45.3, "lon": 6.3},
                    {"lat": 45.4, "lon": 6.4},
                ],
            },
        ],
    }
    item = normalize_osm_element(element, department_code="73")
    assert item is not None
    assert item.source_id == "relation/9001"
    assert item.primary_sport == "vtt"
    assert item.sports == ("vtt",)
    assert item.type_famille == "Sentier VTT"
    assert item.type_name == "Circuit VTT"
    assert item.nature == "exterieur"
    assert item.raw_activities == ("mtb",)
    assert item.route_geometry == "MULTILINESTRING((6.1 45.1,6.2 45.2),(6.3 45.3,6.4 45.4))"
    assert item.lat == pytest.approx(45.25)
    assert item.lon == pytest.approx(6.25)
    assert item.department_code == "73"
    assert item.city_name is None and item.city_code is None
    assert item.access_free is False
    assert item.access_public is True
    assert item.website == "https://trail.example"
    assert item.description == "Boucle"
    assert item.opening_hours == "24/7"


def test_normalize_mtb_trail_unknown_fee_and_invalid_cases() -> None:
    valid = {
        "type": "relation",
        "id": 9002,
        "tags": {"type": "route", "route": "mtb", "name": "Boucle"},
        "members": [
            {
                "type": "way",
                "geometry": [
                    {"lat": 45.1, "lon": 6.1},
                    {"lat": 45.2, "lon": 6.2},
                ],
            }
        ],
    }
    item = normalize_osm_element(valid, department_code="73")
    assert item is not None
    assert item.access_free is True
    assert item.route_geometry == "MULTILINESTRING((6.1 45.1,6.2 45.2))"

    for invalid in (
        {**valid, "tags": {"type": "route", "route": "mtb"}},
        {**valid, "tags": {**valid["tags"], "access": "private"}},
        {**valid, "members": []},
        {
            **valid,
            "members": [
                {
                    "type": "way",
                    "geometry": [
                        {"lat": 45.1, "lon": 6.1},
                        {"lat": 45.1, "lon": 6.1},
                    ],
                }
            ],
        },
    ):
        assert normalize_osm_element(invalid, department_code="73") is None


def test_normalize_osm_bmx_pump_track_and_mixed_sports() -> None:
    bmx = normalize_osm_element(
        {
            "type": "node",
            "id": 10,
            "lat": 45.0,
            "lon": 4.0,
            "tags": {"leisure": "track", "sport": "bmx", "name": "Pump track"},
        }
    )
    assert bmx is not None
    assert bmx.primary_sport == "bmx"
    assert bmx.sports == ("bmx",)
    mixed = normalize_osm_element(
        {
            "type": "node",
            "id": 11,
            "lat": 45.0,
            "lon": 4.0,
            "tags": {"leisure": "skatepark", "sport": "skateboard;bmx", "name": "Skate & BMX"},
        }
    )
    assert mixed is not None
    assert mixed.primary_sport == "bmx"
    assert mixed.sports == ("bmx", "skatepark")
    pump_tag = normalize_osm_element(
        {
            "type": "node",
            "id": 12,
            "lat": 45.0,
            "lon": 4.0,
            "tags": {"leisure": "track", "cycling": "pump_track", "name": "Pumptrack"},
        }
    )
    assert pump_tag is not None
    assert pump_tag.primary_sport == "bmx"
    assert pump_tag.sports == ("bmx",)


def test_normalize_unnamed_fitness_station_gets_public_fallback_name() -> None:
    item = normalize_osm_element(
        {
            "type": "way",
            "id": 622387040,
            "center": {"lat": 43.5480143, "lon": 7.0104953},
            "tags": {"leisure": "fitness_station", "lit": "yes", "sport": "multi"},
        }
    )
    assert item is not None
    assert item.name == "Street workout"
    assert item.primary_sport == "street_workout"
    assert item.sports == ("street_workout", "multisports")
    assert item.nature == "exterieur"
    assert item.access_free is True


def test_normalize_named_fitness_station_without_fee_is_inferred_public() -> None:
    item = normalize_osm_element(
        {
            "type": "node",
            "id": 7,
            "lat": 43.55,
            "lon": 7.01,
            "tags": {"leisure": "fitness_station", "sport": "fitness", "name": "Parc"},
        }
    )
    assert item is not None
    assert item.access_free is True


def test_normalize_indoor_leisure_without_fee_stays_unknown_access() -> None:
    item = normalize_osm_element(
        {
            "type": "node",
            "id": 8,
            "lat": 43.55,
            "lon": 7.01,
            "tags": {"leisure": "pitch", "indoor": "yes", "sport": "basketball", "name": "Salle"},
        }
    )
    assert item is not None
    assert item.nature == "interieur"
    assert item.access_free is None


def test_normalize_unnamed_fitness_station_uses_addr_city_in_name() -> None:
    item = normalize_osm_element(
        {
            "type": "node",
            "id": 501,
            "lat": 43.7009,
            "lon": 7.2689,
            "tags": {
                "leisure": "fitness_station",
                "sport": "fitness",
                "addr:city": "Nice",
            },
        }
    )
    assert item is not None
    assert item.name == "Street workout Nice"
    assert item.city_name == "Nice"


def test_pick_nearest_city_uses_latitude_scaled_distance() -> None:
    cities = [
        ("75056", "Paris", 48.8566, 2.3522, "75", "Paris", "11", "Île-de-France"),
        ("69123", "Lyon", 45.7640, 4.8357, "69", "Rhône", "84", "Auvergne-Rhône-Alpes"),
        ("06029", "Cannes", 43.5528, 7.0174, "06", "Alpes-Maritimes", "93", "PACA"),
    ]
    nearest = _pick_nearest_city(cities, 43.5480143, 7.0104953)
    assert nearest is not None
    assert nearest[1] == "Cannes"
