from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any, Literal

from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from sqlalchemy.orm import Session

from app.api.deps import PlaceFilters
from app.api.routes.cities import list_cities
from app.api.routes.meta import get_meta as meta_route
from app.domain.features import FEATURE_KEYS
from app.domain.sports import SPORTS
from app.services.places import get_place as get_place_service
from app.services.places import search_places as search_places_service

SessionFactory = Callable[[], Session]


def build_mcp(session_factory: SessionFactory) -> MCPServer:
    server = MCPServer(
        "SpotMySport",
        instructions=(
            "Find sports facilities in France. Use find_cities to resolve a city name, "
            "then search places near it. Coordinates are WGS84 degrees; distances in metres."
        ),
    )

    @contextmanager
    def session_scope() -> Iterator[Session]:
        session = session_factory()
        try:
            yield session
        finally:
            session.close()

    @server.tool()
    def get_meta() -> dict[str, Any]:
        """List valid sports, facility types, natures and equipment features."""
        with session_scope() as session:
            return meta_route(session).model_dump(mode="json")

    @server.tool()
    def find_cities(q: str | None = None, limit: int = 10) -> dict[str, Any]:
        """Find French cities by name (accent-insensitive), with INSEE code and coordinates."""
        if not 1 <= limit <= 50:
            raise ToolError("limit must be between 1 and 50")
        if q is not None and len(q) > 100:
            raise ToolError("q must be at most 100 characters")
        with session_scope() as session:
            return list_cities(session, q=q, limit=limit).model_dump(mode="json")

    @server.tool()
    def search_places(
        sport: str | None = None,
        q: str | None = None,
        city: str | None = None,
        lat: float | None = None,
        lon: float | None = None,
        radius_km: float | None = None,
        nature: Literal["interieur", "exterieur"] | None = None,
        access_free: bool | None = None,
        wheelchair: bool | None = None,
        features: list[str] | None = None,
        type_famille: str | None = None,
        limit: int = 20,
    ) -> dict[str, Any]:
        """Search sports facilities, ordered by distance around a point or a city.

        Give either `lat` + `lon` + `radius_km`, or `city` (resolved by name, searched
        within `radius_km` of the city centre, default 10 km), optionally with `sport`,
        `q`, and filters from get_meta. `lat` and `lon` are WGS84 degrees.
        """
        if not 1 <= limit <= 50:
            raise ToolError("limit must be between 1 and 50")
        valid_sports = {item.key for item in SPORTS if item.key != "fitness"}
        if sport is not None and sport not in valid_sports:
            raise ToolError(f"Unknown sport: {sport}. Use get_meta for valid keys.")
        unknown_features = [key for key in features or () if key not in FEATURE_KEYS]
        if unknown_features:
            raise ToolError(f"Unknown feature: {unknown_features[0]}. Use get_meta.")
        if (lat is None) != (lon is None):
            raise ToolError("lat and lon must be provided together")
        city_query = city.strip() if city is not None else ""
        if radius_km is not None and lat is None and lon is None and not city_query:
            raise ToolError("radius_km requires lat and lon, or a city")
        if lat is not None and lon is not None and not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ToolError("lat must be in [-90, 90] and lon in [-180, 180]")
        if radius_km is not None and not 0 < radius_km <= 50:
            raise ToolError("radius_km must be between 0 and 50")

        with session_scope() as session:
            city_code: str | None = None
            if city_query:
                matches = list_cities(session, q=city_query, limit=1).items
                if not matches:
                    raise ToolError(f"City not found: {city_query}")
                chosen = matches[0]
                city_code = chosen.insee_code
                if (
                    lat is None
                    and lon is None
                    and chosen.lat is not None
                    and chosen.lon is not None
                ):
                    lat, lon = chosen.lat, chosen.lon
                    if radius_km is None:
                        radius_km = 10.0

            filters = PlaceFilters(
                q=(q or "").strip() or None,
                city_code=city_code,
                sports=(sport,) if sport else (),
                type_famille=type_famille,
                access_free=access_free,
                nature=nature,
                wheelchair=wheelchair,
                features=tuple(features or ()),
                lat=lat,
                lon=lon,
                radius_km=radius_km,
            )
            page = search_places_service(session, filters, page=1, limit=limit)
            return page.model_dump(mode="json")

    @server.tool()
    def get_place(place_id: int) -> dict[str, Any]:
        """Get full details of a place (address, opening hours, website, sources)."""
        with session_scope() as session:
            place = get_place_service(session, place_id)
            if place is None:
                raise ToolError("Place not found")
            return place.model_dump(mode="json")

    return server
