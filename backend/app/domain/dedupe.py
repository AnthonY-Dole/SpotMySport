from collections.abc import Collection, Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher

from app.domain.parsing import normalise_key


@dataclass(frozen=True)
class MatchCandidate:
    place_id: int
    lat: float
    lon: float
    distance_m: float
    name: str
    site_name: str | None
    sports: frozenset[str]
    type_famille: str | None


def name_similarity(a: str | None, b: str | None) -> float:
    key_a = normalise_key(a) if a else ""
    key_b = normalise_key(b) if b else ""
    if not key_a or not key_b:
        return 0.0
    return SequenceMatcher(None, key_a, key_b).ratio()


def candidate_similarity(osm_name: str, candidate: MatchCandidate) -> float:
    return max(
        name_similarity(osm_name, candidate.name),
        name_similarity(osm_name, candidate.site_name),
    )


def pick_data_es_match(
    osm_name: str,
    osm_sports: Collection[str],
    osm_type_famille: str | None,
    candidates: Sequence[MatchCandidate],
    *,
    radius_m: float = 40.0,
) -> MatchCandidate | None:
    eligible = [
        candidate
        for candidate in candidates
        if candidate.distance_m <= radius_m
        and (
            bool(set(osm_sports) & candidate.sports)
            or (osm_type_famille is not None and candidate.type_famille == osm_type_famille)
        )
    ]
    if not eligible:
        return None
    strong = [
        (candidate_similarity(osm_name, candidate), candidate)
        for candidate in eligible
        if candidate_similarity(osm_name, candidate) >= 0.6
    ]
    if strong:
        strong.sort(key=lambda pair: (-pair[0], pair[1].distance_m, pair[1].place_id))
        return strong[0][1]
    return min(eligible, key=lambda candidate: (candidate.distance_m, candidate.place_id))


def pick_osm_match(
    osm_name: str,
    osm_sports: Collection[str],
    candidates: Sequence[MatchCandidate],
    *,
    radius_m: float = 25.0,
) -> MatchCandidate | None:
    eligible = [
        (candidate_similarity(osm_name, candidate), candidate)
        for candidate in candidates
        if candidate.distance_m <= radius_m
        and (
            bool(set(osm_sports) & candidate.sports)
            or candidate_similarity(osm_name, candidate) >= 0.7
        )
    ]
    if not eligible:
        return None
    strong = [(similarity, candidate) for similarity, candidate in eligible if similarity >= 0.7]
    if strong:
        strong.sort(key=lambda pair: (-pair[0], pair[1].distance_m, pair[1].place_id))
        return strong[0][1]
    nearest = min(eligible, key=lambda pair: (pair[1].distance_m, pair[1].place_id))
    return nearest[1]
