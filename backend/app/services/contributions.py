from dataclasses import dataclass
from datetime import UTC, datetime

import httpx
from geoalchemy2 import WKTElement
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.domain.parsing import clean_text, normalise_key
from app.domain.sports import SPORT_KEYS
from app.models.city import City
from app.models.contribution import Contribution
from app.models.place import Place, PlaceSource

BAN_SEARCH_URL = "https://api-adresse.data.gouv.fr/search/"
_GEOCODE_TYPES = frozenset({"housenumber", "street", "locality", "poi"})


class GeocodeError(RuntimeError):
    pass


class ContributionConflictError(RuntimeError):
    pass


@dataclass(frozen=True)
class GeocodeResult:
    lat: float
    lon: float
    postal_code: str | None
    city_name: str | None
    city_code: str | None


def geocode_place(
    address: str | None,
    city_name: str | None,
    name: str | None,
    *,
    client: httpx.Client | None = None,
) -> GeocodeResult:
    city = clean_text(city_name)
    candidates: list[str] = []
    if clean_text(address):
        candidates.append(" ".join(part for part in (clean_text(address), city) if part))
    if clean_text(name) and city:
        candidates.append(" ".join(part for part in (clean_text(name), city) if part))
    if not candidates:
        raise GeocodeError("Aucune adresse exploitable")

    owns_client = client is None
    http = client or httpx.Client(follow_redirects=True, timeout=10.0)
    try:
        for query in candidates:
            try:
                response = http.get(
                    BAN_SEARCH_URL,
                    params={"q": query, "limit": 1},
                    headers={"User-Agent": "SpotMySport/0.1 (local MVP)"},
                )
                response.raise_for_status()
                payload = response.json()
            except (httpx.HTTPError, ValueError):
                continue
            features = payload.get("features") if isinstance(payload, dict) else None
            if not isinstance(features, list) or not features:
                continue
            feature = features[0]
            if not isinstance(feature, dict):
                continue
            properties = feature.get("properties")
            geometry = feature.get("geometry")
            if not isinstance(properties, dict) or not isinstance(geometry, dict):
                continue
            result_type = str(properties.get("type") or "")
            if result_type not in _GEOCODE_TYPES:
                continue
            raw_score = properties.get("score")
            if isinstance(raw_score, bool) or not isinstance(raw_score, (int, float, str)):
                continue
            try:
                score = float(raw_score)
            except (TypeError, ValueError):
                continue
            if score < 0.6:
                continue
            result_city = clean_text(str(properties.get("city") or ""))
            if city and result_city:
                target_key = normalise_key(city)
                result_key = normalise_key(result_city)
                if target_key != result_key and target_key not in result_key:
                    continue
            coordinates = geometry.get("coordinates")
            if not isinstance(coordinates, list) or len(coordinates) < 2:
                continue
            try:
                lon, lat = float(coordinates[0]), float(coordinates[1])
            except (TypeError, ValueError):
                continue
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                continue
            return GeocodeResult(
                lat=lat,
                lon=lon,
                postal_code=clean_text(str(properties.get("postcode") or "")),
                city_name=result_city,
                city_code=clean_text(str(properties.get("citycode") or "")),
            )
    finally:
        if owns_client:
            http.close()
    raise GeocodeError("Adresse introuvable")


def _find_city(session: Session, geocode: GeocodeResult, city_name: str | None) -> City | None:
    if geocode.city_code:
        city = session.get(City, geocode.city_code)
        if city is not None:
            return city
    needle = clean_text(geocode.city_name) or clean_text(city_name)
    if needle:
        return session.scalars(
            select(City)
            .where(func.lower(City.name) == needle.lower())
            .order_by(City.place_count.desc(), City.insee_code.asc())
        ).first()
    return None


def _resolve_sport(sport: str | None) -> str:
    cleaned = clean_text(sport)
    if cleaned and cleaned in SPORT_KEYS and cleaned != "fitness":
        return cleaned
    return "autre"


def _create_place(session: Session, contribution: Contribution) -> Place:
    geocode = geocode_place(contribution.address, contribution.city_name, contribution.name)
    city = _find_city(session, geocode, contribution.city_name)
    sport = _resolve_sport(contribution.sport)
    place = Place(
        name=contribution.name,
        site_name=contribution.name,
        description=contribution.message,
        primary_sport=sport,
        sports=[sport],
        type_name="Lieu contribué",
        type_famille="Lieu contribué",
        nature="exterieur",
        address=contribution.address,
        postal_code=geocode.postal_code,
        city_name=(city.name if city is not None else geocode.city_name) or contribution.city_name,
        city_code=city.insee_code if city is not None else geocode.city_code,
        department_code=city.department_code if city is not None else None,
        department_name=city.department_name if city is not None else None,
        region_code=city.region_code if city is not None else None,
        region_name=city.region_name if city is not None else None,
        location=WKTElement(f"POINT({geocode.lon} {geocode.lat})", srid=4326),
        access_free=True,
        access_public=None,
        wheelchair=None,
        features={},
        dimensions={},
        equipment_count=1,
        equipment_breakdown={"Lieu contribué": 1},
        raw_activities=[],
        is_active=True,
    )
    session.add(place)
    session.flush()
    session.add(
        PlaceSource(
            place_id=place.id,
            source="contribution",
            source_id=str(contribution.id),
            licence="Contribution communautaire",
            source_url=None,
            contributed_fields=["name", "description", "sport", "address", "position"],
        )
    )
    return place


def accept_contribution(session: Session, contribution: Contribution) -> Contribution:
    if contribution.status == "accepted":
        return contribution
    if contribution.status == "rejected":
        raise ContributionConflictError("Contribution already rejected")
    if contribution.kind == "new_place" and contribution.place_id is None:
        place = _create_place(session, contribution)
        contribution.place_id = place.id
    contribution.status = "accepted"
    contribution.reviewed_at = datetime.now(UTC)
    session.commit()
    session.refresh(contribution)
    return contribution


def reject_contribution(session: Session, contribution: Contribution) -> Contribution:
    if contribution.status == "rejected":
        return contribution
    if contribution.status == "accepted":
        raise ContributionConflictError("Contribution already accepted")
    contribution.status = "rejected"
    contribution.reviewed_at = datetime.now(UTC)
    session.commit()
    session.refresh(contribution)
    return contribution


def get_contribution_for_update(session: Session, contribution_id: int) -> Contribution | None:
    return session.scalars(
        select(Contribution).where(Contribution.id == contribution_id).with_for_update()
    ).first()
