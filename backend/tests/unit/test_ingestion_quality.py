from typing import Any

from app.ingestion.normalize import (
    NormalizedPlace,
    aggregate_data_es_group,
    normalize_data_es_row,
    normalize_osm_element,
)


def data_es_row(**overrides: str) -> dict[str, str]:
    row = {
        "equip_numero": "E001",
        "inst_numero": "I001",
        "equip_nom": "Court de tennis",
        "inst_nom": "Tennis Club",
        "aps_name": "Tennis",
        "equip_type_name": "Court de tennis",
        "equip_type_famille": "Court de tennis",
        "equip_nature": "Extérieur",
        "inst_adresse": "1 rue du Club",
        "inst_cp": "2700",
        "new_name": "Évreux",
        "new_code": "27229",
        "dep_code": "27",
        "dep_nom": "Eure",
        "reg_code": "28",
        "reg_nom": "Normandie",
        "equip_coordonnees": "49.024, 1.150",
        "equip_acc_libre": "true",
        "equip_ouv_public_bool": "true",
        "equip_hs_bool": "Non",
    }
    row.update(overrides)
    return row


def test_data_es_rejects_diffuse_and_uncertain_facilities() -> None:
    assert (
        normalize_data_es_row(
            data_es_row(
                equip_type_name="Boucle de randonnée",
                equip_type_famille="Divers équipements Sports de nature",
            )
        )
        is None
    )
    assert (
        normalize_data_es_row(
            data_es_row(
                equip_type_name="Site de pêche",
                equip_type_famille="Site d'activités aquatiques et nautiques",
            )
        )
        is None
    )
    assert (
        normalize_data_es_row(
            data_es_row(
                equip_type_name="Aire de décollage",
                equip_type_famille="Site d'activités aériennes",
            )
        )
        is None
    )


def test_postal_codes_are_normalized() -> None:
    item = normalize_data_es_row(data_es_row(inst_cp="2700"))
    assert item is not None
    assert item.postal_code == "02700"
    item = normalize_data_es_row(data_es_row(inst_cp="33400 Talence"))
    assert item is not None
    assert item.postal_code == "33400"
    item = normalize_data_es_row(data_es_row(inst_cp="Aix en provence"))
    assert item is not None
    assert item.postal_code is None


def test_data_es_groups_adjacent_equipment_into_one_site() -> None:
    items: list[NormalizedPlace] = []
    for number in range(1, 5):
        item = normalize_data_es_row(
            data_es_row(
                equip_numero=f"E00{number}",
                equip_nom=f"Court de tennis {number}",
                equip_coordonnees=f"{49.024 + number * 0.0001}, {1.150 + number * 0.0001}",
            )
        )
        assert item is not None
        items.append(item)
    grouped = aggregate_data_es_group(items)
    assert grouped.name == "Tennis Club"
    assert grouped.equipment_count == 4
    assert grouped.equipment_breakdown == {"Court de tennis": 4}
    assert grouped.source_ids == ("E001", "E002", "E003", "E004")
    assert grouped.sports == ("tennis",)
    assert grouped.lat != items[0].lat


def test_data_es_duplicate_equipment_is_counted_once() -> None:
    first = normalize_data_es_row(data_es_row(equip_numero="E001"))
    second = normalize_data_es_row(data_es_row(equip_numero="E002"))
    assert first is not None and second is not None
    grouped = aggregate_data_es_group([first, second])
    assert grouped.equipment_count == 1
    assert grouped.source_ids == ("E001", "E002")


def test_osm_rejects_route_and_non_physical_hiking_spots() -> None:
    hikes: list[dict[str, Any]] = [
        {
            "type": "relation",
            "id": 1,
            "center": {"lat": 42.2, "lon": 9.0},
            "tags": {
                "type": "route",
                "route": "hiking",
                "name": "Gorges de la Restonica",
            },
        },
        {
            "type": "node",
            "id": 2,
            "lat": 45.0,
            "lon": 4.0,
            "tags": {
                "leisure": "pitch",
                "sport": "swimming;hiking",
                "tourism": "attraction",
                "name": "Site touristique",
            },
        },
    ]
    assert all(normalize_osm_element(element) is None for element in hikes)
