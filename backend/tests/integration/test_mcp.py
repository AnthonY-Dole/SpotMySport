import asyncio
import json
from typing import Any

import httpx2
from fastapi.testclient import TestClient
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamable_http_client
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from app.ingestion.apply import refresh_reference_tables
from app.main import create_app
from tests.integration.factories import insert_place

MCP_HEADERS = {
    "Accept": "application/json, text/event-stream",
    "Content-Type": "application/json",
}


def _rpc(
    client: TestClient,
    method: str,
    params: dict[str, Any] | None = None,
    request_id: int = 1,
) -> dict[str, Any]:
    payload: dict[str, Any] = {"jsonrpc": "2.0", "id": request_id, "method": method}
    if params is not None:
        payload["params"] = params
    response = client.post("/mcp", json=payload, headers=MCP_HEADERS, follow_redirects=False)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


def _call_tool(
    client: TestClient, name: str, arguments: dict[str, Any] | None = None
) -> dict[str, Any]:
    body = _rpc(client, "tools/call", {"name": name, "arguments": arguments or {}})
    result: dict[str, Any] = body["result"]
    return result


def _tool_json(result: dict[str, Any]) -> Any:
    return json.loads(result["content"][0]["text"])


def test_mcp_initialize_and_lists_tools(client: TestClient) -> None:
    body = _rpc(
        client,
        "initialize",
        {
            "protocolVersion": "2025-06-18",
            "capabilities": {},
            "clientInfo": {"name": "pytest", "version": "1"},
        },
    )
    assert body["result"]["serverInfo"]["name"] == "SpotMySport"

    tools = _rpc(client, "tools/list")["result"]["tools"]
    assert {tool["name"] for tool in tools} == {
        "get_meta",
        "find_cities",
        "search_places",
        "get_place",
    }


def test_mcp_get_meta_returns_taxonomy(client: TestClient, db_session: Session) -> None:
    insert_place(db_session)
    db_session.commit()

    result = _call_tool(client, "get_meta")

    assert not result.get("isError")
    meta = _tool_json(result)
    assert len(meta["sports"]) == 25
    assert all(sport["key"] != "fitness" for sport in meta["sports"])
    assert {"key": "football", "label": "Football"} in meta["sports"]
    assert [feature["key"] for feature in meta["features"]] == [
        "douche",
        "sanitaires",
        "vestiaires",
        "eclairage",
        "tribunes",
    ]


def test_mcp_find_cities_resolves_name(client: TestClient, db_session: Session) -> None:
    insert_place(db_session)
    refresh_reference_tables(db_session)
    db_session.commit()

    result = _call_tool(client, "find_cities", {"q": "lyo", "limit": 5})

    assert not result.get("isError")
    cities = _tool_json(result)["items"]
    assert [(city["name"], city["insee_code"]) for city in cities] == [("Lyon", "69123")]
    assert cities[0]["lat"] is not None
    assert cities[0]["lon"] is not None


def test_mcp_search_places_by_city_and_sport(client: TestClient, db_session: Session) -> None:
    insert_place(db_session, name="Stade de Lyon")
    insert_place(
        db_session,
        name="Salle de basket",
        primary_sport="basketball",
        sports=["basketball"],
        lat=45.77,
        lon=4.85,
    )
    insert_place(
        db_session,
        name="Basket Paris",
        primary_sport="basketball",
        sports=["basketball"],
        city_name="Paris",
        city_code="75056",
        postal_code="75001",
        lat=48.8566,
        lon=2.3522,
    )
    refresh_reference_tables(db_session)
    db_session.commit()

    result = _call_tool(client, "search_places", {"city": "Lyon", "sport": "basketball"})

    assert not result.get("isError")
    page = _tool_json(result)
    assert page["total"] == 1
    assert [item["name"] for item in page["items"]] == ["Salle de basket"]
    assert page["items"][0]["distance_m"] is not None


def test_mcp_search_places_by_coordinates_and_radius(
    client: TestClient, db_session: Session
) -> None:
    insert_place(db_session, name="Spot Lyon", lat=45.764, lon=4.8357)
    insert_place(
        db_session,
        name="Spot Paris",
        city_name="Paris",
        city_code="75056",
        postal_code="75001",
        lat=48.8566,
        lon=2.3522,
    )
    db_session.commit()

    result = _call_tool(
        client,
        "search_places",
        {"lat": 45.764, "lon": 4.8357, "radius_km": 5, "sport": "football"},
    )

    assert not result.get("isError")
    page = _tool_json(result)
    assert [item["name"] for item in page["items"]] == ["Spot Lyon"]
    assert 0 <= page["items"][0]["distance_m"] < 1000


def test_mcp_get_place_returns_detail_and_sources(client: TestClient, db_session: Session) -> None:
    place_id = insert_place(db_session, name="Stade de Lyon")
    db_session.commit()

    result = _call_tool(client, "get_place", {"place_id": place_id})

    assert not result.get("isError")
    place = _tool_json(result)
    assert place["name"] == "Stade de Lyon"
    assert place["sources"][0]["source"] == "data_es"


def test_mcp_tool_errors_are_clear(client: TestClient, db_session: Session) -> None:
    place_id = insert_place(db_session)
    refresh_reference_tables(db_session)
    db_session.commit()

    cases = [
        ("search_places", {"city": "Atlantis"}, "City not found"),
        ("search_places", {"sport": "quidditch"}, "Unknown sport"),
        ("search_places", {"features": ["sauna"]}, "Unknown feature"),
        ("search_places", {"lat": 45.764}, "lat and lon"),
        ("search_places", {"lon": 4.8357}, "lat and lon"),
        ("search_places", {"radius_km": 5}, "radius_km"),
        ("search_places", {"lat": 45.764, "lon": 4.8357, "radius_km": 0}, "radius_km"),
        ("search_places", {"lat": 45.764, "lon": 4.8357, "radius_km": 51}, "radius_km"),
        ("search_places", {"limit": 0}, "limit"),
        ("find_cities", {"limit": 0}, "limit"),
        ("find_cities", {"limit": 51}, "limit"),
        ("find_cities", {"q": "x" * 101}, "q"),
        ("get_place", {"place_id": place_id + 999}, "Place not found"),
    ]
    for name, arguments, expected in cases:
        result = _call_tool(client, name, arguments)
        assert result.get("isError") is True, (name, arguments)
        assert expected in result["content"][0]["text"], (name, arguments, result)


def test_mcp_search_places_city_with_radius(client: TestClient, db_session: Session) -> None:
    insert_place(
        db_session,
        name="Salle de basket",
        primary_sport="basketball",
        sports=["basketball"],
        lat=45.77,
        lon=4.85,
    )
    refresh_reference_tables(db_session)
    db_session.commit()

    result = _call_tool(
        client,
        "search_places",
        {"city": "Lyon", "sport": "basketball", "radius_km": 5},
    )

    assert not result.get("isError")
    page = _tool_json(result)
    assert [item["name"] for item in page["items"]] == ["Salle de basket"]


def test_mcp_accepts_public_host_header(client: TestClient) -> None:
    response = client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        headers={**MCP_HEADERS, "Host": "spot-my-sport.vercel.app"},
        follow_redirects=False,
    )

    assert response.status_code == 200, response.text
    assert response.json()["result"]["tools"]


def test_mcp_unknown_tool_returns_clean_error(client: TestClient) -> None:
    body = _rpc(client, "tools/call", {"name": "nope", "arguments": {}})

    result = body["result"]
    assert result["isError"] is True
    assert "Unknown tool: nope" in result["content"][0]["text"]
    assert _rpc(client, "tools/list")["result"]["tools"]


def test_mcp_official_client_handshake_and_tool_call(engine: Engine) -> None:
    async def run() -> None:
        app = create_app(engine=engine)
        async with app.router.lifespan_context(app):
            transport = httpx2.ASGITransport(app=app)
            async with (
                httpx2.AsyncClient(
                    transport=transport, base_url="http://spot-my-sport.vercel.app"
                ) as http_client,
                streamable_http_client(
                    "http://spot-my-sport.vercel.app/mcp", http_client=http_client
                ) as (read_stream, write_stream),
                ClientSession(read_stream, write_stream) as session,
            ):
                init = await session.initialize()
                assert init.server_info.name == "SpotMySport"
                tools = await session.list_tools()
                assert {tool.name for tool in tools.tools} == {
                    "get_meta",
                    "find_cities",
                    "search_places",
                    "get_place",
                }
                result = await session.call_tool("get_meta", {})
                assert not result.is_error
                meta = json.loads(result.content[0].text)
                assert len(meta["sports"]) == 25

    asyncio.run(run())
