from pathlib import Path

from app.ingestion.adapters.data_es import iter_rows
from app.ingestion.normalize import normalize_data_es_row

FIXTURE = Path("tests/fixtures/data_es_sample.csv")


def _rows_by_id() -> dict[str, dict[str, str]]:
    return {row["equip_numero"]: row for row in iter_rows(FIXTURE)}


def test_normalize_full_football_row() -> None:
    item = normalize_data_es_row(_rows_by_id()["E001"])
    assert item is not None
    assert item.source == "data_es"
    assert item.source_id == "E001"
    assert item.name == "Terrain de football"
    assert item.site_name == "Stade Municipal"
    assert item.primary_sport == "football"
    assert item.sports == ("football",)
    assert item.nature == "exterieur"
    assert item.city_code == "69123"
    assert item.department_code == "69"
    assert item.region_name == "Auvergne-Rhône-Alpes"
    assert (item.lat, item.lon) == (45.764, 4.8357)
    assert item.access_free is True
    assert item.access_public is True
    assert item.wheelchair is True
    assert item.website == "https://example.org/e001"
    assert item.phone is None
    assert item.opening_hours is None
    assert item.description is None
    assert item.is_active is True
    assert item.source_updated_at is not None
    assert str(item.source_updated_at) == "2026-01-15"
    assert item.features == {
        "douche": True,
        "eclairage": True,
        "tribunes": 500,
        "sol": "Gazon naturel",
    }
    assert item.dimensions == {"longueur": 105.0, "largeur": 68.0, "surface": 7140.0}
    assert item.raw_activities == ("Football",)


def test_normalize_out_of_service_row_is_inactive() -> None:
    item = normalize_data_es_row(_rows_by_id()["E002"])
    assert item is not None
    assert item.is_active is False
    assert item.primary_sport == "natation"
    assert item.dimensions["bassin_profondeur_min"] == 1.2


def test_normalize_falls_back_to_x_y_coordinates() -> None:
    item = normalize_data_es_row(_rows_by_id()["E003"])
    assert item is not None
    assert (item.lat, item.lon) == (45.7667, 4.88)
    assert item.name == "Gymnase"
    assert item.site_name == "Gymnase des Gratte-Ciel"
    assert item.primary_sport == "basketball"


def test_normalize_skips_rows_without_valid_coordinates() -> None:
    rows = _rows_by_id()
    assert normalize_data_es_row(rows["E004"]) is None
    assert normalize_data_es_row(rows["E005"]) is None


def test_normalize_falls_back_to_installation_name() -> None:
    item = normalize_data_es_row(_rows_by_id()["E006"])
    assert item is not None
    assert item.name == "Salle Polyvalente"
    assert item.site_name == "Salle Polyvalente"
    assert item.primary_sport == "volleyball"
    assert item.is_active is True


def test_normalize_returns_none_when_source_id_missing() -> None:
    assert normalize_data_es_row({"equip_nom": "Terrain", "equip_coordonnees": "45.0, 4.0"}) is None
