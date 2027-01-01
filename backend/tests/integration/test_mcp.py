import json
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.ingestion.apply import refresh_reference_tables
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
    response = client.post("/mcp", json=payload, headers=MCP_HEADERS)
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
    assert {tool["name"] for tool in tools} == {"get_meta", "find_cities"}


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
