from collections.abc import Mapping

from app.domain.parsing import clean_text, parse_bool, parse_float, parse_int

FEATURES: tuple[tuple[str, str], ...] = (
    ("douche", "Douche"),
    ("sanitaires", "Sanitaires"),
    ("vestiaires", "Vestiaires"),
    ("eclairage", "Éclairage"),
    ("tribunes", "Tribunes"),
)
FEATURE_KEYS: frozenset[str] = frozenset(key for key, _label in FEATURES)

DIMENSION_LABELS: dict[str, str] = {
    "longueur": "Longueur",
    "largeur": "Largeur",
    "hauteur": "Hauteur",
    "surface": "Surface",
    "bassin_longueur": "Longueur du bassin",
    "bassin_largeur": "Largeur du bassin",
    "bassin_surface": "Surface du bassin",
    "bassin_profondeur_min": "Profondeur min",
    "bassin_profondeur_max": "Profondeur max",
    "piste_longueur": "Longueur de piste",
    "sae_hauteur": "Hauteur SAE",
    "sae_surface": "Surface SAE",
    "sae_couloirs": "Couloirs",
}

_BOOLEAN_FEATURE_FIELDS: tuple[tuple[str, str], ...] = (
    ("douche", "equip_douche"),
    ("sanitaires", "equip_sanit"),
    ("vestiaires", "equip_vest_sport"),
    ("eclairage", "equip_eclair"),
)

_DIMENSION_FIELDS: tuple[tuple[str, str], ...] = (
    ("longueur", "equip_long"),
    ("largeur", "equip_larg"),
    ("hauteur", "equip_haut"),
    ("surface", "equip_surf"),
    ("bassin_longueur", "equip_bassin_long"),
    ("bassin_largeur", "equip_bassin_larg"),
    ("bassin_surface", "equip_bassin_surf"),
    ("bassin_profondeur_min", "equip_bassin_min"),
    ("bassin_profondeur_max", "equip_bassin_max"),
    ("piste_longueur", "equip_piste_long"),
    ("sae_hauteur", "equip_sae_haut"),
    ("sae_surface", "equip_sae_surf"),
)


def extract_features(row: Mapping[str, str]) -> dict[str, object]:
    features: dict[str, object] = {}
    for name, column in _BOOLEAN_FEATURE_FIELDS:
        if parse_bool(row.get(column)) is True:
            features[name] = True
    tribunes = parse_int(row.get("equip_trib_nb"))
    if tribunes is not None:
        features["tribunes"] = tribunes
    sol = clean_text(row.get("equip_sol"))
    if sol is not None:
        features["sol"] = sol
    return features


def extract_dimensions(row: Mapping[str, str]) -> dict[str, float | int]:
    dimensions: dict[str, float | int] = {}
    for name, column in _DIMENSION_FIELDS:
        value = parse_float(row.get(column))
        if value is not None:
            dimensions[name] = value
    couloirs = parse_int(row.get("equip_sae_couloir"))
    if couloirs is not None:
        dimensions["sae_couloirs"] = couloirs
    return dimensions
