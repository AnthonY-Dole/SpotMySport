import math
import re
import unicodedata
from datetime import date
from typing import Literal

NATURES: tuple[tuple[str, str], ...] = (
    ("interieur", "Intérieur"),
    ("exterieur", "Extérieur"),
)

_TRUE = {"true", "oui", "1", "yes"}
_FALSE = {"false", "non", "0", "no"}
_NON_ALNUM = re.compile(r"[^a-z0-9]+")


def clean_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = " ".join(value.split())
    return cleaned or None


def normalise_key(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value)
    without_accents = "".join(c for c in decomposed if not unicodedata.combining(c))
    ascii_text = without_accents.lower().replace("œ", "oe").replace("æ", "ae")
    return _NON_ALNUM.sub(" ", ascii_text).strip()


def parse_bool(value: str | None) -> bool | None:
    cleaned = clean_text(value)
    if cleaned is None:
        return None
    token = cleaned.lower()
    if token in _TRUE:
        return True
    if token in _FALSE:
        return False
    return None


_EXTERIOR_NATURES = frozenset(
    {
        "exterieur",
        "decouvert",
        "site naturel",
        "site naturel amenage",
        "exterieur couvert",
        "site artificiel",
        "decouvrable",
    }
)


def parse_nature(value: str | None) -> Literal["interieur", "exterieur"] | None:
    cleaned = clean_text(value)
    if cleaned is None:
        return None
    key = normalise_key(cleaned)
    if key == "interieur":
        return "interieur"
    if key in _EXTERIOR_NATURES:
        return "exterieur"
    return None


def parse_float(value: str | None) -> float | None:
    cleaned = clean_text(value)
    if cleaned is None:
        return None
    try:
        number = float(cleaned.replace(",", "."))
    except ValueError:
        return None
    if not math.isfinite(number):
        return None
    return number


def parse_int(value: str | None) -> int | None:
    cleaned = clean_text(value)
    if cleaned is None:
        return None
    try:
        return int(cleaned)
    except ValueError:
        return None


def parse_date(value: str | None) -> date | None:
    cleaned = clean_text(value)
    if cleaned is None or len(cleaned) < 10:
        return None
    try:
        return date.fromisoformat(cleaned[:10])
    except ValueError:
        return None


def _valid_lat_lon(lat: float | None, lon: float | None) -> tuple[float, float] | None:
    if lat is None or lon is None:
        return None
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
        return None
    return (lat, lon)


def parse_coordinates(
    coord: str | None, x: str | None, y: str | None
) -> tuple[float, float] | None:
    cleaned = clean_text(coord)
    if cleaned is not None:
        parts = cleaned.split(",")
        if len(parts) == 2:
            pair = _valid_lat_lon(parse_float(parts[0]), parse_float(parts[1]))
            if pair is not None:
                return pair
    return _valid_lat_lon(parse_float(y), parse_float(x))


def split_activities(value: str | None) -> list[str]:
    if value is None:
        return []
    seen: set[str] = set()
    result: list[str] = []
    for part in value.split(","):
        cleaned = clean_text(part)
        if cleaned is not None and cleaned not in seen:
            seen.add(cleaned)
            result.append(cleaned)
    return result


def normalize_postal_code(value: str | None) -> str | None:
    cleaned = clean_text(value)
    if cleaned is None:
        return None
    match = re.search(r"\d{4,5}", cleaned)
    if match is None:
        return None
    digits = match.group(0)
    if len(digits) == 4:
        digits = digits.zfill(5)
    return digits if len(digits) == 5 else None


def department_from_postcode(postcode: str | None) -> str | None:
    cleaned = clean_text(postcode)
    if cleaned is None or len(cleaned) != 5 or not cleaned.isdigit():
        return None
    if cleaned.startswith(("97", "98")):
        return cleaned[:3]
    if cleaned.startswith("20"):
        return "2A" if int(cleaned) < 20200 else "2B"
    return cleaned[:2]
