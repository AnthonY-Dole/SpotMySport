from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

from mcp.server import MCPServer
from sqlalchemy.orm import Session

from app.api.routes.cities import list_cities
from app.api.routes.meta import get_meta as meta_route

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
        with session_scope() as session:
            return list_cities(session, q=q, limit=limit).model_dump(mode="json")

    return server
