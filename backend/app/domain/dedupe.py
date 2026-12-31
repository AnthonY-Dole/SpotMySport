import re
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher

from app.domain.parsing import normalise_key

_TRAILING_NUMBER = re.compile(r"(?:^|\s)(?:n|no|numero)?\s*\d+\s*$")
_GENERIC_NAMES = frozenset(
    {
        "gymnase",
        "terrain",
        "terrain de football",
        "terrain de tennis",
        "court",
        "court de tennis",
        "salle",
        "salle de sport",
        "salle polyvalente",
        "stade",
        "stade municipal",
        "complexe sportif",
        "city stade",
        "multisports",
        "piscine",
        "boulodrome",
        "terrain de petanque",
    }
)


def site_base_name(name: str | None) -> str:
    key = normalise_key(name) if name else ""
    return _TRAILING_NUMBER.sub("", key).strip()


def _is_generic(name: str | None) -> bool:
    return site_base_name(name) in _GENERIC_NAMES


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


def _ambiguous(matches: list[tuple[float, MatchCandidate]]) -> bool:
    if len(matches) < 2:
        return False
    first, second = matches[0], matches[1]
    return first[0] - second[0] < 0.05 and abs(first[1].distance_m - second[1].distance_m) < 10.0


def pick_data_es_match(
    osm_name: str,
    osm_sports: Collection[str],
    osm_type_famille: str | None,
    candidates: Sequence[MatchCandidate],
    *,
    radius_m: float = 40.0,
) -> MatchCandidate | None:
    matches: list[tuple[float, MatchCandidate]] = []
    for candidate in candidates:
        if candidate.distance_m > radius_m:
            continue
        if not (
            bool(set(osm_sports) & candidate.sports)
            or (osm_type_famille is not None and candidate.type_famille == osm_type_famille)
        ):
            continue
        similarity = candidate_similarity(osm_name, candidate)
        if similarity < 0.6:
            continue
        if _is_generic(osm_name) and _is_generic(candidate.name):
            same_exact_name = normalise_key(osm_name) == normalise_key(candidate.name)
            exact_site = (
                candidate.site_name and name_similarity(osm_name, candidate.site_name) >= 0.95
            )
            if not same_exact_name and not exact_site:
                continue
        matches.append((similarity, candidate))
    if not matches:
        return None
    matches.sort(key=lambda pair: (-pair[0], pair[1].distance_m, pair[1].place_id))
    if _ambiguous(matches):
        return None
    return matches[0][1]


def pick_osm_match(
    osm_name: str,
    osm_sports: Collection[str],
    osm_type_famille: str | None,
    candidates: Sequence[MatchCandidate],
    *,
    radius_m: float = 60.0,
) -> MatchCandidate | None:
    base = site_base_name(osm_name)
    if not base:
        return None
    matches: list[MatchCandidate] = []
    for candidate in candidates:
        if candidate.distance_m > radius_m:
            continue
        if not (set(osm_sports) & candidate.sports):
            continue
        if osm_type_famille is not None and candidate.type_famille != osm_type_famille:
            continue
        candidate_base = site_base_name(candidate.name)
        if candidate_base != base:
            continue
        if base in _GENERIC_NAMES and not any(char.isdigit() for char in osm_name + candidate.name):
            continue
        matches.append(candidate)
    if len(matches) != 1:
        return None
    return matches[0]
