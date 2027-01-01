import pytest

from app.domain.sports import (
    OSM_SPORT_MAP,
    SPORT_KEYS,
    SPORTS,
    bmx_hint,
    canonical_sports,
    osm_sports,
    sport_label,
    street_workout_hint,
)


def test_canonical_sports_maps_activities_and_orders_primary_first() -> None:
    assert canonical_sports(["Football"]) == ("football", ["football"])
    assert canonical_sports(["Basket-Ball", "Tennis de table"]) == (
        "basketball",
        ["basketball", "tennis_de_table"],
    )


def test_canonical_sports_falls_back_to_type_and_then_autre() -> None:
    assert canonical_sports([], "Terrain de football", None) == ("football", ["football"])
    assert canonical_sports(["Pétanque"], "Autre", None) == ("petanque", ["petanque"])
    assert canonical_sports([], "Aire de sports de glace sportive") == (
        "sports_glace",
        ["sports_glace"],
    )
    assert canonical_sports([], "Cascade de glace") == ("escalade", ["escalade"])
    assert canonical_sports(["Inconnu"], "Autre", None) == ("autre", ["autre"])


def test_canonical_sports_uses_type_name_when_famille_maps_to_nothing() -> None:
    assert canonical_sports([], "Autre", "Piscine découverte") == ("natation", ["natation"])


def test_canonical_sports_dedupes_and_checks_table_tennis_before_tennis() -> None:
    assert canonical_sports(["Tennis de table", "Tennis", "Tennis de table"]) == (
        "tennis_de_table",
        ["tennis_de_table", "tennis"],
    )


def test_canonical_sports_covers_combat_nautical_and_outdoor_labels() -> None:
    assert canonical_sports(["Judo, Karaté"]) == ("sports_combat", ["sports_combat"])
    assert canonical_sports(["Voile", "Canoë"]) == ("sports_nautiques", ["sports_nautiques"])
    assert canonical_sports(["Parcours sportif"]) == ("street_workout", ["street_workout"])
    assert canonical_sports(
        ["Activités de forme et de santé", "Tennis de table"],
        "Parcours sportif/santé",
        "Parcours sportif/santé",
    ) == ("street_workout", ["street_workout", "tennis_de_table"])
    assert canonical_sports(
        ["Musculation"], "Salle ou terrain spécialisé", "Aire de fitness/street workout"
    ) == ("street_workout", ["street_workout", "fitness"])
    assert street_workout_hint("Barres fixes (x3)") is True
    assert street_workout_hint("PRESENCE DE BARRES DE DANSE ET DE MIROIRS") is False
    assert canonical_sports(["VTT"]) == ("cyclisme", ["cyclisme"])
    assert canonical_sports(["Piste d'athlétisme"]) == ("athletisme", ["athletisme"])
    assert canonical_sports(["Escalade"]) == ("escalade", ["escalade"])
    assert canonical_sports(["Équitation"]) == ("equitation", ["equitation"])


def test_osm_sports_maps_tags_and_keeps_raw_labels() -> None:
    primary, keys, raw = osm_sports({"sport": "soccer;table_tennis"})
    assert (primary, keys, raw) == (
        "football",
        ["football", "tennis_de_table"],
        ["soccer", "table_tennis"],
    )
    assert osm_sports({"leisure": "pitch"}) == ("autre", ["autre"], [])


def test_osm_sports_handles_unknown_tokens_and_duplicates() -> None:
    primary, keys, raw = osm_sports({"sport": "Soccer;unknown;soccer"})
    assert (primary, keys, raw) == ("football", ["football"], ["soccer", "unknown", "soccer"])


def test_bmx_and_vtt_taxonomy_keeps_vtt_activity_in_cyclisme() -> None:
    assert sport_label("cyclisme") == "Vélo"
    assert sport_label("bmx") == "BMX"
    assert sport_label("vtt") == "VTT"
    assert canonical_sports(["VTT"]) == ("cyclisme", ["cyclisme"])
    assert canonical_sports(["Piste VTT enfants"]) == ("cyclisme", ["cyclisme"])


def test_bmx_classification_wins_without_cyclisme_and_preserves_other_sports() -> None:
    assert canonical_sports(["Bicross (BMX)", "Planche à roulettes (Skate)"]) == (
        "bmx",
        ["bmx", "skatepark"],
    )
    assert canonical_sports(["BMX", "VTT"]) == ("bmx", ["bmx"])
    assert canonical_sports(["BMX"], "Piste d'athlétisme", None) == ("bmx", ["bmx"])
    assert canonical_sports([], "Piste d'athlétisme", "Piste de bicross") == ("bmx", ["bmx"])
    assert bmx_hint("Pump track") is True
    assert bmx_hint("Piste de bicross") is True
    assert bmx_hint("VTT") is False


def test_sports_taxonomy_is_complete_and_labels_fall_back_to_autre() -> None:
    assert len(SPORTS) == 26
    assert [s.key for s in SPORTS][:3] == ["football", "basketball", "tennis"]
    assert SPORTS[-1].key == "autre"
    assert frozenset(s.key for s in SPORTS) == SPORT_KEYS
    assert sport_label("tennis_de_table") == "Tennis de table"
    assert sport_label("inconnu") == "Autre"


@pytest.mark.parametrize(
    ("osm_key", "canonical"),
    [
        ("soccer", "football"),
        ("swimming", "natation"),
        ("athletics", "athletisme"),
        ("climbing", "escalade"),
        ("skateboard", "skatepark"),
        ("fitness", "fitness"),
        ("multi", "multisports"),
        ("cycling", "cyclisme"),
        ("bmx", "bmx"),
        ("mtb", "cyclisme"),
        ("boxing", "sports_combat"),
        ("sailing", "sports_nautiques"),
        ("shooting", "tir"),
        ("equestrian", "equitation"),
        ("golf", "golf"),
    ],
)
def test_osm_sport_map_examples(osm_key: str, canonical: str) -> None:
    assert OSM_SPORT_MAP[osm_key] == canonical
