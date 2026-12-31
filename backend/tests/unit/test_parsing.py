from datetime import date

from app.domain.parsing import (
    NATURES,
    clean_text,
    department_from_postcode,
    normalise_key,
    parse_bool,
    parse_coordinates,
    parse_date,
    parse_float,
    parse_int,
    parse_nature,
    split_activities,
)


def test_parse_bool_accepts_source_variants_and_rejects_noise() -> None:
    assert parse_bool("Oui") is True
    assert parse_bool("true") is True
    assert parse_bool("0") is False
    assert parse_bool("Non") is False
    assert parse_bool("") is None
    assert parse_bool("peut-être") is None


def test_parse_bool_handles_all_documented_tokens() -> None:
    assert parse_bool("TRUE") is True
    assert parse_bool("yes") is True
    assert parse_bool("1") is True
    assert parse_bool("false") is False
    assert parse_bool("no") is False
    assert parse_bool(None) is None


def test_clean_text_collapses_whitespace_and_returns_none_when_empty() -> None:
    assert clean_text("  Gymnase   Jules \n Renard ") == "Gymnase Jules Renard"
    assert clean_text("   ") is None
    assert clean_text(None) is None


def test_normalise_key_strips_accents_and_punctuation() -> None:
    assert normalise_key("Athlétisme (Piste)") == "athletisme piste"
    assert normalise_key("  Jean-Michel  ") == "jean michel"
    assert normalise_key("Équitation") == "equitation"


def test_parse_nature_maps_known_values_only() -> None:
    assert parse_nature("Intérieur") == "interieur"
    assert parse_nature("interieur") == "interieur"
    assert parse_nature("Extérieur") == "exterieur"
    assert parse_nature("Extérieure") is None
    assert parse_nature(None) is None
    assert NATURES == (("interieur", "Intérieur"), ("exterieur", "Extérieur"))


def test_parse_nature_maps_data_es_values() -> None:
    for value in (
        "Découvert",
        "Site naturel aménagé",
        "Site naturel",
        "Extérieur couvert",
        "Site artificiel",
        "Découvrable",
    ):
        assert parse_nature(value) == "exterieur"
    assert parse_nature("Découverte") is None


def test_parse_numbers_handle_decimal_comma_and_invalid_values() -> None:
    assert parse_float("47.5") == 47.5
    assert parse_float("1,25") == 1.25
    assert parse_float(" nan ") is None
    assert parse_float("abc") is None
    assert parse_float(None) is None
    assert parse_int(" 500 ") == 500
    assert parse_int("12.5") is None
    assert parse_int("") is None


def test_parse_date_accepts_iso_prefix_only() -> None:
    assert parse_date("2024-05-03") == date(2024, 5, 3)
    assert parse_date("2024-05-03T10:00:00Z") == date(2024, 5, 3)
    assert parse_date("03/05/2024") is None
    assert parse_date("2024-13-40") is None
    assert parse_date(None) is None


def test_parse_coordinates_prefers_combined_then_xy_and_rejects_out_of_range() -> None:
    assert parse_coordinates("47.0059, 3.16007", None, None) == (47.0059, 3.16007)
    assert parse_coordinates("", "3.16007", "47.0059") == (47.0059, 3.16007)
    assert parse_coordinates("95.0, 3.0", "3.0", "95.0") is None
    assert parse_coordinates("abc", None, None) is None


def test_parse_coordinates_falls_back_when_combined_is_invalid() -> None:
    assert parse_coordinates("abc", "3.16007", "47.0059") == (47.0059, 3.16007)
    assert parse_coordinates("abc", "181.0", "47.0") is None
    assert parse_coordinates("47.0", "3.0", "47.0") == (47.0, 3.0)
    assert parse_coordinates(None, None, "47.0") is None


def test_split_activities_trims_dedupes_and_keeps_order() -> None:
    assert split_activities(" Football, ,Basket-Ball,Football , Tennis ") == [
        "Football",
        "Basket-Ball",
        "Tennis",
    ]
    assert split_activities("") == []
    assert split_activities(None) == []


def test_department_from_postcode_handles_corsica_and_overseas() -> None:
    assert department_from_postcode("69001") == "69"
    assert department_from_postcode("20000") == "2A"
    assert department_from_postcode("20200") == "2B"
    assert department_from_postcode("97400") == "974"
    assert department_from_postcode("97600") == "976"
    assert department_from_postcode("") is None
    assert department_from_postcode("7500") is None
    assert department_from_postcode("2A004") is None
