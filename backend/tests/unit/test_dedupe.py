from app.domain.dedupe import (
    MatchCandidate,
    candidate_similarity,
    name_similarity,
    pick_data_es_match,
    pick_osm_match,
)


def candidate(
    place_id: int,
    *,
    distance_m: float,
    name: str = "Stade Municipal",
    site_name: str | None = None,
    sports: frozenset[str] = frozenset({"football"}),
    type_famille: str | None = "Terrain de sports",
) -> MatchCandidate:
    return MatchCandidate(
        place_id=place_id,
        lat=45.75,
        lon=4.85,
        distance_m=distance_m,
        name=name,
        site_name=site_name,
        sports=sports,
        type_famille=type_famille,
    )


def test_name_similarity_is_case_and_accent_insensitive() -> None:
    assert name_similarity("Stade Municipal", "Stade municipal") == 1.0
    assert name_similarity("Stade", "Stade") == 1.0
    assert name_similarity(None, "Stade") == 0.0
    assert name_similarity("", "Stade") == 0.0
    assert name_similarity("Stade Municipal", "Piscine") < 0.6


def test_candidate_similarity_uses_site_name() -> None:
    item = candidate(
        place_id=1,
        distance_m=10,
        name="Terrain de football",
        site_name="Stade Municipal",
    )
    assert candidate_similarity("Stade Municipal", item) == 1.0


def test_data_es_pick_prefers_similarity_over_distance() -> None:
    near_weak = candidate(
        place_id=1,
        distance_m=5,
        name="Terrain de football",
    )
    farther_strong = candidate(
        place_id=2,
        distance_m=12,
        name="Stade Municipale",
    )
    assert candidate_similarity("Stade Municipal", near_weak) < 0.6
    assert candidate_similarity("Stade Municipal", farther_strong) >= 0.6
    picked = pick_data_es_match(
        "Stade Municipal", {"football"}, "Terrain de sports", [near_weak, farther_strong]
    )
    assert picked is not None
    assert picked.place_id == 2


def test_data_es_pick_ignores_candidates_beyond_40_m() -> None:
    too_far = candidate(place_id=1, distance_m=41)
    picked = pick_data_es_match("Stade Municipal", {"football"}, "Terrain de sports", [too_far])
    assert picked is None


def test_data_es_pick_ignores_incompatible_candidates() -> None:
    incompatible = candidate(
        place_id=1,
        distance_m=5,
        sports=frozenset({"tennis"}),
        type_famille="Piscine",
    )
    assert (
        pick_data_es_match("Stade Municipal", {"football"}, "Terrain de sports", [incompatible])
        is None
    )


def test_data_es_pick_eligible_by_type_famille() -> None:
    same_type = candidate(
        place_id=1,
        distance_m=5,
        sports=frozenset({"tennis"}),
        type_famille="Terrain de sports",
    )
    picked = pick_data_es_match("Stade Municipal", {"football"}, "Terrain de sports", [same_type])
    assert picked is not None
    assert picked.place_id == 1


def test_data_es_pick_falls_back_to_nearest_compatible() -> None:
    near = candidate(place_id=1, distance_m=5, name="Terrain de football")
    far = candidate(place_id=2, distance_m=20, name="Terrain de football")
    picked = pick_data_es_match("Stade Municipal", {"football"}, None, [far, near])
    assert picked is not None
    assert picked.place_id == 1


def test_data_es_pick_tie_breaks_by_distance_then_place_id() -> None:
    first = candidate(place_id=7, distance_m=10)
    second = candidate(place_id=3, distance_m=10)
    picked = pick_data_es_match("Stade Municipal", {"football"}, None, [first, second])
    assert picked is not None
    assert picked.place_id == 3


def test_osm_pick_prefers_high_similarity_over_distance() -> None:
    near = candidate(place_id=1, distance_m=5, name="Terrain de football")
    far = candidate(
        place_id=2,
        distance_m=10,
        name="Stade Municipal",
        sports=frozenset({"tennis"}),
    )
    picked = pick_osm_match("Stade Municipal", {"football"}, [near, far])
    assert picked is not None
    assert picked.place_id == 2


def test_osm_pick_falls_back_to_nearest_same_sport() -> None:
    far = candidate(place_id=1, distance_m=8, name="Terrain de football")
    near = candidate(place_id=2, distance_m=3, name="Terrain de football")
    picked = pick_osm_match("Stade Municipal", {"football"}, [far, near])
    assert picked is not None
    assert picked.place_id == 2


def test_osm_pick_respects_25_m_radius() -> None:
    too_far = candidate(place_id=1, distance_m=26, name="Stade Municipal")
    assert pick_osm_match("Stade Municipal", {"football"}, [too_far]) is None
