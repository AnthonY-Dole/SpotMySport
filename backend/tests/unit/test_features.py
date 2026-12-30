from app.domain.features import (
    DIMENSION_LABELS,
    FEATURE_KEYS,
    FEATURES,
    extract_dimensions,
    extract_features,
)


def test_extract_features_keeps_only_populated_values() -> None:
    row = {
        "equip_douche": "true",
        "equip_sanit": "false",
        "equip_eclair": "Oui",
        "equip_vest_sport": "",
        "equip_trib_nb": "500",
        "equip_sol": "Gazon naturel",
    }
    assert extract_features(row) == {
        "douche": True,
        "eclairage": True,
        "tribunes": 500,
        "sol": "Gazon naturel",
    }


def test_extract_features_ignores_unknown_booleans_and_empty_sol() -> None:
    row = {
        "equip_douche": "peut-être",
        "equip_trib_nb": "",
        "equip_sol": "   ",
    }
    assert extract_features(row) == {}


def test_extract_dimensions_parses_verified_field_names() -> None:
    row = {
        "equip_long": "105",
        "equip_larg": "68,0",
        "equip_haut": "",
        "equip_surf": "7140",
        "equip_bassin_long": "25",
        "equip_bassin_larg": "12.5",
        "equip_bassin_surf": "312,5",
        "equip_bassin_min": "1.2",
        "equip_bassin_max": "2.0",
        "equip_piste_long": "400",
        "equip_sae_haut": "12",
        "equip_sae_surf": "250",
        "equip_sae_couloir": "18",
    }
    assert extract_dimensions(row) == {
        "longueur": 105.0,
        "largeur": 68.0,
        "surface": 7140.0,
        "bassin_longueur": 25.0,
        "bassin_largeur": 12.5,
        "bassin_surface": 312.5,
        "bassin_profondeur_min": 1.2,
        "bassin_profondeur_max": 2.0,
        "piste_longueur": 400.0,
        "sae_hauteur": 12.0,
        "sae_surface": 250.0,
        "sae_couloirs": 18,
    }


def test_extract_dimensions_skips_invalid_or_missing_values() -> None:
    assert extract_dimensions({"equip_long": "abc", "equip_larg": None}) == {}


def test_feature_and_dimension_taxonomy_are_fixed() -> None:
    assert FEATURES == (
        ("douche", "Douche"),
        ("sanitaires", "Sanitaires"),
        ("vestiaires", "Vestiaires"),
        ("eclairage", "Éclairage"),
        ("tribunes", "Tribunes"),
    )
    assert (
        frozenset({"douche", "sanitaires", "vestiaires", "eclairage", "tribunes"}) == FEATURE_KEYS
    )
    assert DIMENSION_LABELS["bassin_profondeur_min"] == "Profondeur min"
    assert DIMENSION_LABELS["sae_couloirs"] == "Couloirs"
