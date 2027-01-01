import json
from pathlib import Path
from typing import Any

import httpx
import pytest

from app.ingestion.adapters import osm


def test_build_department_query_uses_exact_insee_code() -> None:
    query = osm.build_department_query("75")
    assert '["ref:INSEE"="75"]' in query
    assert '["ref:INSEE"~' not in query
    assert "[out:json]" in query
    assert 'nwr["sport"](area.a)' in query
    assert "out center tags;" in query


def test_build_department_query_uses_osm_split_codes_for_rhone() -> None:
    query = osm.build_department_query("69")
    assert '["ref:INSEE"~"^(69D|69M)$"]' in query
    assert '["ref:INSEE"="69"]' not in query


def test_build_department_trails_query_requests_relation_geometry() -> None:
    query = osm.build_department_trails_query("69")
    assert '["ref:INSEE"~"^(69D|69M)$"]' in query
    assert 'relation["route"="mtb"](area.a)' in query
    assert 'way["highway"~"^(path|track)$"]["mtb:scale"](area.a)' in query
    assert 'way["highway"~"^(path|track)$"]["mtb"~"^(yes|designated)$"](area.a)' in query
    assert "(.allways; - .routeways;)->.standalone;" in query
    assert "(.routes; .standalone;);" in query
    assert "out geom;" in query
    assert "out center tags;" not in query


def test_fetch_department_trails_does_not_cache_and_retries(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    attempts: list[httpx.Request] = []
    sleeps: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        attempts.append(request)
        if len(attempts) == 1:
            return httpx.Response(429)
        return httpx.Response(200, json={"elements": [{"type": "relation", "id": 9}]})

    monkeypatch.setattr(
        osm, "settings", osm.settings.model_copy(update={"overpass_url": "https://overpass.test"})
    )
    monkeypatch.setattr(osm.time, "sleep", lambda seconds: sleeps.append(seconds))
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        first = osm.fetch_department_trails("69", client=client)
        second = osm.fetch_department_trails("69", client=client)
    assert first == second == {"elements": [{"type": "relation", "id": 9}]}
    assert len(attempts) == 3
    assert sleeps == [1]
    assert attempts[0].method == "POST"
    assert attempts[0].headers["user-agent"] == osm.settings.user_agent
    assert "route%22%3D%22mtb%22" in attempts[0].content.decode()


def test_fetch_department_caches_and_force_refetches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json={"elements": [{"type": "node", "id": 1}]})

    monkeypatch.setattr(
        osm, "settings", osm.settings.model_copy(update={"overpass_url": "https://overpass.test"})
    )
    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        first = osm.fetch_department("69", tmp_path, client=client)
        second = osm.fetch_department("69", tmp_path, client=client)
        assert len(calls) == 1
        assert second == first
        path = osm.osm_cache_path(tmp_path, "69")
        assert path == tmp_path / "osm" / "dep_69.json"
        assert json.loads(path.read_text())["elements"][0]["id"] == 1

        third = osm.fetch_department("69", tmp_path, force=True, client=client)
        assert len(calls) == 2
        assert third == {"elements": [{"type": "node", "id": 1}]}
        assert calls[-1].method == "POST"
        body = calls[-1].content.decode()
        assert "ref%3AINSEE" in body
        assert calls[-1].headers["user-agent"] == osm.settings.user_agent


def test_fetch_department_retries_5xx_then_succeeds(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    attempts: list[int] = []
    sleeps: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        attempts.append(1)
        if len(attempts) < 3:
            return httpx.Response(500, text="boom")
        return httpx.Response(200, json={"elements": []})

    monkeypatch.setattr(osm.time, "sleep", lambda seconds: sleeps.append(seconds))
    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        payload = osm.fetch_department("69", tmp_path, client=client)
    assert payload == {"elements": []}
    assert len(attempts) == 3
    assert sleeps == [1, 2]


def test_fetch_department_raises_after_exhausting_attempts(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    attempts: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        attempts.append(1)
        return httpx.Response(503)

    monkeypatch.setattr(osm.time, "sleep", lambda seconds: None)
    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client, pytest.raises(osm.OverpassError):
        osm.fetch_department("69", tmp_path, client=client)
    assert len(attempts) == 3
    assert not osm.osm_cache_path(tmp_path, "69").exists()


def test_fetch_department_does_not_retry_client_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(osm.time, "sleep", lambda seconds: None)
    attempts: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        attempts.append(1)
        return httpx.Response(400)

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client, pytest.raises(osm.OverpassError):
        osm.fetch_department("69", tmp_path, client=client)
    assert len(attempts) == 1


def test_iter_elements_handles_missing_key() -> None:
    payload: dict[str, Any] = {"elements": [{"id": 1}, {"id": 2}]}
    assert [item["id"] for item in osm.iter_elements(payload)] == [1, 2]
    assert list(osm.iter_elements({})) == []
