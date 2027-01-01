from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from app.domain.parsing import clean_text, normalise_key


@dataclass(frozen=True)
class Sport:
    key: str
    label: str


SPORTS: tuple[Sport, ...] = (
    Sport("football", "Football"),
    Sport("basketball", "Basket-ball"),
    Sport("tennis", "Tennis"),
    Sport("rugby", "Rugby"),
    Sport("handball", "Handball"),
    Sport("volleyball", "Volleyball"),
    Sport("badminton", "Badminton"),
    Sport("tennis_de_table", "Tennis de table"),
    Sport("natation", "Natation"),
    Sport("athletisme", "Athlétisme"),
    Sport("escalade", "Escalade"),
    Sport("skatepark", "Skatepark"),
    Sport("fitness", "Fitness / musculation"),
    Sport("street_workout", "Street workout"),
    Sport("multisports", "Multisports"),
    Sport("cyclisme", "Vélo"),
    Sport("bmx", "BMX"),
    Sport("vtt", "VTT"),
    Sport("sports_combat", "Sports de combat"),
    Sport("sports_nautiques", "Sports nautiques"),
    Sport("tir", "Tir"),
    Sport("equitation", "Équitation"),
    Sport("golf", "Golf"),
    Sport("petanque", "Pétanque / boules"),
    Sport("sports_glace", "Sports de glace"),
    Sport("autre", "Autre"),
)

SPORT_KEYS: frozenset[str] = frozenset(sport.key for sport in SPORTS)
_LABELS: dict[str, str] = {sport.key: sport.label for sport in SPORTS}

STREET_WORKOUT_KEYWORDS: tuple[str, ...] = (
    "street workout",
    "calisthenics",
    "callisthenie",
    "parcours sportif",
    "parcours sante",
    "parcours de sante",
    "agres",
    "barre de traction",
    "barres de traction",
    "barre fixe",
    "barres fixes",
    "tractions",
    "dips",
)

BMX_KEYWORDS: tuple[str, ...] = ("bmx", "bicross", "pump track", "pumptrack")

# Order matters: "tennis de table" must be tested before "tennis".
_ACTIVITY_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("bmx", BMX_KEYWORDS),
    ("tennis_de_table", ("tennis de table",)),
    ("football", ("football",)),
    ("basketball", ("basket",)),
    ("tennis", ("tennis",)),
    ("rugby", ("rugby",)),
    ("handball", ("handball", "hand ball")),
    ("volleyball", ("volley",)),
    ("badminton", ("badminton",)),
    ("natation", ("natation", "bassin", "piscine", "nage")),
    ("cyclisme", ("cyclisme", "vtt", "velo", "cyclable")),
    ("athletisme", ("athletisme", "piste")),
    ("escalade", ("escalade", "grimpe", "cascade de glace")),
    ("sports_glace", ("patinoire", "sports de glace", "glace")),
    ("petanque", ("petanque", "boules", "boulodrome")),
    ("skatepark", ("skate", "roller")),
    ("street_workout", STREET_WORKOUT_KEYWORDS),
    ("fitness", ("fitness", "musculation")),
    ("multisports", ("multisport",)),
    (
        "sports_combat",
        ("judo", "karate", "boxe", "lutte", "arts martiaux", "sport de combat", "aikido"),
    ),
    (
        "sports_nautiques",
        ("voile", "canoe", "aviron", "surf", "nautique", "kayak", "plongee"),
    ),
    ("tir", ("tir", "archerie", "tir a l arc")),
    ("equitation", ("equitation", "poney")),
    ("golf", ("golf",)),
)

OSM_SPORT_MAP: dict[str, str] = {
    "soccer": "football",
    "football": "football",
    "basketball": "basketball",
    "tennis": "tennis",
    "table_tennis": "tennis_de_table",
    "tennis_de_table": "tennis_de_table",
    "rugby": "rugby",
    "rugby_union": "rugby",
    "rugby_league": "rugby",
    "handball": "handball",
    "volleyball": "volleyball",
    "badminton": "badminton",
    "swimming": "natation",
    "natation": "natation",
    "athletics": "athletisme",
    "athletisme": "athletisme",
    "climbing": "escalade",
    "escalade": "escalade",
    "skateboard": "skatepark",
    "skatepark": "skatepark",
    "fitness": "fitness",
    "calisthenics": "street_workout",
    "street_workout": "street_workout",
    "multi": "multisports",
    "multisport": "multisports",
    "multisports": "multisports",
    "cycling": "cyclisme",
    "bmx": "bmx",
    "mtb": "cyclisme",
    "cyclisme": "cyclisme",
    "martial_arts": "sports_combat",
    "boxing": "sports_combat",
    "judo": "sports_combat",
    "karate": "sports_combat",
    "wrestling": "sports_combat",
    "kickboxing": "sports_combat",
    "sports_combat": "sports_combat",
    "sailing": "sports_nautiques",
    "canoe": "sports_nautiques",
    "surf": "sports_nautiques",
    "rowing": "sports_nautiques",
    "kayaking": "sports_nautiques",
    "diving": "sports_nautiques",
    "windsurfing": "sports_nautiques",
    "sports_nautiques": "sports_nautiques",
    "shooting": "tir",
    "archery": "tir",
    "tir": "tir",
    "equestrian": "equitation",
    "equitation": "equitation",
    "golf": "golf",
    "boules": "petanque",
    "petanque": "petanque",
    "ice_skating": "sports_glace",
    "ice_hockey": "sports_glace",
}


def sport_label(key: str) -> str:
    return _LABELS.get(key, "Autre")


def _map_label(label: str) -> str | None:
    key = normalise_key(label)
    if not key:
        return None
    if key == "autre":
        return None
    if key in SPORT_KEYS and key != "vtt":
        return key
    for sport_key, keywords in _ACTIVITY_RULES:
        if any(keyword in key for keyword in keywords):
            return sport_key
    return None


def street_workout_hint(*values: str | None) -> bool:
    for value in values:
        key = normalise_key(value or "")
        if key and any(keyword in key for keyword in STREET_WORKOUT_KEYWORDS):
            return True
    return False


def bmx_hint(*values: str | None) -> bool:
    for value in values:
        key = normalise_key(value or "")
        if key and any(keyword in key for keyword in BMX_KEYWORDS):
            return True
    return False


def canonical_sports(
    activities: Sequence[str],
    type_famille: str | None = None,
    type_name: str | None = None,
) -> tuple[str, list[str]]:
    keys: list[str] = []
    for activity in activities:
        mapped = _map_label(activity)
        if mapped is not None and mapped not in keys:
            keys.append(mapped)
    type_keys: list[str] = []
    for fallback in (type_famille, type_name):
        if fallback:
            mapped = _map_label(fallback)
            if mapped is not None and mapped not in type_keys:
                type_keys.append(mapped)
    if "bmx" in keys:
        keys = ["bmx"] + [key for key in keys if key not in {"bmx", "cyclisme"}]
    elif "bmx" in type_keys:
        keys = ["bmx"]
    elif "street_workout" in keys or "street_workout" in type_keys:
        keys = ["street_workout"] + [key for key in (*keys, *type_keys) if key != "street_workout"]
    elif not keys:
        keys = type_keys[:1]
    if not keys:
        keys.append("autre")
    return keys[0], keys


def osm_sports(tags: Mapping[str, str]) -> tuple[str, list[str], list[str]]:
    raw_tokens: list[str] = []
    keys: list[str] = []
    for token in (tags.get("sport") or "").split(";"):
        cleaned = clean_text(token)
        if cleaned is None:
            continue
        token_key = cleaned.lower()
        raw_tokens.append(token_key)
        mapped = OSM_SPORT_MAP.get(token_key)
        if mapped is not None and mapped not in keys:
            keys.append(mapped)
    if not keys:
        return "autre", ["autre"], raw_tokens
    return keys[0], keys, raw_tokens
