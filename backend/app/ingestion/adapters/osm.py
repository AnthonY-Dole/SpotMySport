import json
import os
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx

from app.config import get_settings

settings = get_settings()

LEISURE_TYPES = (
    "pitch",
    "sports_centre",
    "stadium",
    "swimming_pool",
    "track",
    "fitness_station",
    "skatepark",
    "climbing",
    "sports_hall",
)


class OverpassError(RuntimeError):
    pass


# OSM split Rhône (69D) and Métropole de Lyon (69M) where Data ES keeps the single code 69.
DEPARTMENT_INSEE_ALIASES: dict[str, tuple[str, ...]] = {"69": ("69D", "69M")}


def _insee_filter(dep_code: str) -> str:
    aliases = DEPARTMENT_INSEE_ALIASES.get(dep_code)
    if aliases:
        return f'"ref:INSEE"~"^({"|".join(aliases)})$"'
    return f'"ref:INSEE"="{dep_code}"'


def build_department_query(dep_code: str) -> str:
    leisure_regex = "^(" + "|".join(LEISURE_TYPES) + ")$"
    insee_filter = _insee_filter(dep_code)
    return (
        "[out:json][timeout:180]; "
        f'area["boundary"="administrative"]["admin_level"="6"][{insee_filter}]->.a; '
        f'( nwr["leisure"~"{leisure_regex}"](area.a); nwr["sport"](area.a); ); '
        "out center tags;"
    )


def build_department_trails_query(dep_code: str) -> str:
    insee_filter = _insee_filter(dep_code)
    return (
        "[out:json][timeout:180]; "
        f'area["boundary"="administrative"]["admin_level"="6"][{insee_filter}]->.a; '
        'relation["route"="mtb"](area.a)->.routes; '
        "way(r.routes)->.routeways; "
        "( "
        'way["highway"~"^(path|track)$"]["mtb:scale"](area.a); '
        'way["highway"~"^(path|track)$"]["mtb"~"^(yes|designated)$"](area.a); '
        ")->.allways; "
        "(.allways; - .routeways;)->.standalone; "
        "(.routes; .standalone;); "
        "out geom;"
    )


def osm_cache_path(cache_dir: Path, dep_code: str) -> Path:
    return cache_dir / "osm" / f"dep_{dep_code}.json"


def _post_overpass(
    dep_code: str,
    query: str,
    *,
    client: httpx.Client | None,
    max_attempts: int,
) -> dict[str, Any]:
    headers = {"User-Agent": settings.user_agent}
    owns_client = client is None
    http_client = client or httpx.Client(headers=headers, timeout=200.0)
    try:
        for attempt in range(max_attempts):
            try:
                response = http_client.post(
                    settings.overpass_url, data={"data": query}, headers=headers, timeout=200.0
                )
            except httpx.TransportError as exc:
                if attempt + 1 >= max_attempts:
                    raise OverpassError(f"Overpass request failed for {dep_code}: {exc}") from exc
                time.sleep(2**attempt)
                continue
            if response.status_code == 200:
                payload: dict[str, Any] = response.json()
                return payload
            if response.status_code == 429 or response.status_code >= 500:
                if attempt + 1 >= max_attempts:
                    raise OverpassError(f"Overpass returned {response.status_code} for {dep_code}")
                time.sleep(2**attempt)
                continue
            raise OverpassError(f"Overpass returned {response.status_code} for {dep_code}")
        raise OverpassError(f"Overpass request failed for {dep_code}")
    finally:
        if owns_client:
            http_client.close()


def fetch_department(
    dep_code: str,
    cache_dir: Path,
    *,
    force: bool = False,
    client: httpx.Client | None = None,
    max_attempts: int = 3,
) -> dict[str, Any]:
    path = osm_cache_path(cache_dir, dep_code)
    if path.exists() and not force:
        return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]

    payload = _post_overpass(
        dep_code, build_department_query(dep_code), client=client, max_attempts=max_attempts
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = path.with_suffix(".json.part")
    temp_path.write_text(json.dumps(payload), encoding="utf-8")
    os.replace(temp_path, path)
    return payload


def fetch_department_trails(
    dep_code: str,
    *,
    client: httpx.Client | None = None,
    max_attempts: int = 3,
) -> dict[str, Any]:
    return _post_overpass(
        dep_code,
        build_department_trails_query(dep_code),
        client=client,
        max_attempts=max_attempts,
    )


def iter_elements(payload: dict[str, Any]) -> Iterator[dict[str, Any]]:
    yield from payload.get("elements", [])
