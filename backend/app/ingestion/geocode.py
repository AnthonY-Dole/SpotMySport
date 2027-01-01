import json
import logging
from collections.abc import Mapping
from pathlib import Path

import httpx

from app.config import get_settings
from app.domain.parsing import clean_text, normalise_key, normalize_postal_code

logger = logging.getLogger(__name__)

BAN_SEARCH_URL = "https://api-adresse.data.gouv.fr/search/"
_ACCEPTED_TYPES = frozenset({"housenumber", "street", "locality", "poi"})
_NAME_MIN_SCORE = 0.85
_ADDRESS_MIN_SCORE = 0.70


class DataEsGeocoder:
    """Best-effort BAN geocoding for Data ES rows that lack coordinates."""

    def __init__(self, cache_dir: Path, client: httpx.Client):
        self._path = cache_dir / "geocode" / "data_es.json"
        self._client = client
        self._cache: dict[str, list[float] | None] = {}
        self._dirty = 0
        self._consecutive_errors = 0
        self._disabled = False
        if self._path.exists():
            try:
                raw = json.loads(self._path.read_text(encoding="utf-8"))
                if isinstance(raw, dict):
                    self._cache = raw
            except (OSError, ValueError):
                logger.warning("Ignoring unreadable geocode cache: %s", self._path)

    def _save(self) -> None:
        if not self._dirty:
            return
        self._path.parent.mkdir(parents=True, exist_ok=True)
        part = self._path.with_suffix(".part")
        part.write_text(json.dumps(self._cache, separators=(",", ":")), encoding="utf-8")
        part.replace(self._path)
        self._dirty = 0

    def close(self) -> None:
        self._save()

    @staticmethod
    def _cache_key(row: Mapping[str, str]) -> str:
        parts = [
            clean_text(row.get("inst_nom")) or "",
            clean_text(row.get("equip_nom")) or "",
            clean_text(row.get("inst_adresse")) or "",
            normalize_postal_code(row.get("inst_cp")) or "",
            clean_text(row.get("new_name")) or "",
            clean_text(row.get("new_code")) or "",
        ]
        return "|".join(normalise_key(part) if part else "" for part in parts)

    @staticmethod
    def _queries(row: Mapping[str, str]) -> list[tuple[str, float]]:
        city = clean_text(row.get("new_name"))
        postal = normalize_postal_code(row.get("inst_cp"))
        suffix = " ".join(part for part in (postal, city) if part)
        queries: list[tuple[str, float]] = []
        seen: set[str] = set()
        for key in ("inst_nom", "equip_nom"):
            name = clean_text(row.get(key))
            if not name:
                continue
            query = f"{name} {suffix}".strip()
            if query not in seen:
                seen.add(query)
                queries.append((query, _NAME_MIN_SCORE))
        address = clean_text(row.get("inst_adresse"))
        if address and normalise_key(address) != normalise_key(city or ""):
            query = f"{address} {suffix}".strip()
            if query not in seen:
                queries.append((query, _ADDRESS_MIN_SCORE))
        return queries

    def _lookup(self, row: Mapping[str, str]) -> tuple[float, float] | None:
        if self._disabled:
            return None
        citycode = clean_text(row.get("new_code"))
        postal = normalize_postal_code(row.get("inst_cp"))
        for query, min_score in self._queries(row):
            params: dict[str, str | int] = {"q": query, "limit": 1}
            if citycode:
                params["citycode"] = citycode
            elif postal:
                params["postcode"] = postal
            try:
                response = self._client.get(
                    BAN_SEARCH_URL,
                    params=params,
                    timeout=5.0,
                    headers={"User-Agent": get_settings().user_agent},
                )
                response.raise_for_status()
                payload = response.json()
                self._consecutive_errors = 0
            except Exception:
                self._consecutive_errors += 1
                if self._consecutive_errors >= 3:
                    self._disabled = True
                    logger.warning("BAN geocoding disabled after repeated errors")
                continue
            features = payload.get("features") if isinstance(payload, dict) else None
            if not isinstance(features, list) or not features:
                continue
            feature = features[0]
            if not isinstance(feature, dict):
                continue
            properties = feature.get("properties")
            if not isinstance(properties, dict):
                continue
            result_citycode = clean_text(str(properties.get("citycode") or ""))
            if citycode and result_citycode != citycode:
                continue
            result_postal = normalize_postal_code(str(properties.get("postcode") or ""))
            if postal and result_postal and result_postal != postal:
                continue
            result_type = clean_text(str(properties.get("type") or ""))
            if result_type not in _ACCEPTED_TYPES:
                continue
            raw_score = properties.get("score")
            if isinstance(raw_score, bool) or not isinstance(raw_score, (int, float, str)):
                continue
            try:
                score = float(raw_score)
            except (TypeError, ValueError):
                continue
            if score < min_score:
                continue
            geometry = feature.get("geometry")
            coordinates = geometry.get("coordinates") if isinstance(geometry, dict) else None
            if not isinstance(coordinates, list) or len(coordinates) < 2:
                continue
            try:
                lon, lat = float(coordinates[0]), float(coordinates[1])
            except (TypeError, ValueError):
                continue
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                continue
            return (lat, lon)
        return None

    def geocode_row(self, row: Mapping[str, str]) -> tuple[float, float] | None:
        key = self._cache_key(row)
        if key in self._cache:
            cached = self._cache[key]
            if isinstance(cached, list) and len(cached) == 2:
                return (float(cached[0]), float(cached[1]))
            return None
        coordinates = self._lookup(row)
        self._cache[key] = [coordinates[0], coordinates[1]] if coordinates else None
        self._dirty += 1
        if self._dirty >= 20:
            self._save()
        return coordinates
