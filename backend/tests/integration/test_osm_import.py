import csv
import io
import re
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.ingestion.adapters import osm
from app.ingestion.pipeline import run_osm
from app.ingestion.runs import get_checkpoint
from app.models import ImportRun, Place, PlaceSource, PostalCode

FIXTURE = Path("tests/fixtures/data_es_sample.csv")


@pytest.fixture(autouse=True)
def _no_sleep(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(osm.time, "sleep", lambda seconds: None)


def fake_csv_client(content: bytes) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200, content=content, headers={"content-type": "text/csv; charset=utf-8"}
        )

    return httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True)


def csv_bytes_with_data_es_overrides(overrides: dict[str, dict[str, str]]) -> bytes:
    reader = csv.DictReader(io.StringIO(FIXTURE.read_text(encoding="utf-8")), delimiter=";")
    fieldnames = list(reader.fieldnames or [])
    rows = list(reader)
    for row in rows:
        row.update(overrides.get(row["equip_numero"], {}))
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=fieldnames, delimiter=";", lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue().encode()


def csv_bytes_with_75_department() -> bytes:
    reader = csv.DictReader(io.StringIO(FIXTURE.read_text(encoding="utf-8")), delimiter=";")
    fieldnames = list(reader.fieldnames or [])
    rows = list(reader)
    base = next(row for row in rows if row["equip_numero"] == "E001")
    paris = dict(base)
    paris.update(
        {
            "equip_numero": "E007",
            "equip_nom": "Terrain de Paris",
            "inst_nom": "Stade de Paris",
            "new_name": "Paris",
            "new_code": "75056",
            "inst_cp": "75001",
            "dep_code": "75",
            "dep_nom": "Paris",
            "reg_code": "11",
            "reg_nom": "Île-de-France",
            "equip_coordonnees": "48.8566, 2.3522",
            "equip_x": "",
            "equip_y": "",
        }
    )
    rows.append(paris)
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=fieldnames, delimiter=";", lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue().encode()


def osm_node(node_id: int, lat: float, lon: float, **tags: str) -> dict[str, Any]:
    return {"type": "node", "id": node_id, "lat": lat, "lon": lon, "tags": tags}


def osm_trail_relation(relation_id: int, name: str) -> dict[str, Any]:
    return {
        "type": "relation",
        "id": relation_id,
        "tags": {"type": "route", "route": "mtb", "name": name},
        "members": [
            {
                "type": "way",
                "geometry": [
                    {"lat": 45.75, "lon": 4.83},
                    {"lat": 45.76, "lon": 4.84},
                    {"lat": 45.77, "lon": 4.85},
                ],
            },
        ],
    }


def osm_mtb_way(
    way_id: int,
    name: str | None = None,
    *,
    lat: float = 45.75,
    lon: float = 4.83,
    **tags: str,
) -> dict[str, Any]:
    all_tags = {"highway": "path", "mtb:scale": "1", **tags}
    if name is not None:
        all_tags["name"] = name
    return {
        "type": "way",
        "id": way_id,
        "tags": all_tags,
        "geometry": [
            {"lat": lat, "lon": lon},
            {"lat": lat + 0.001, "lon": lon + 0.001},
            {"lat": lat + 0.002, "lon": lon + 0.002},
        ],
    }


def overpass_payload(elements: list[dict[str, Any]]) -> dict[str, Any]:
    return {"elements": elements}


def fake_overpass_client(
    payloads: dict[str, dict[str, Any]],
    calls: list[str] | None = None,
    trail_payloads: dict[str, dict[str, Any]] | None = None,
) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        query = parse_qs(request.content.decode())["data"][0]
        match = re.search(r'\["ref:INSEE"="([^"]+)"\]', query)
        if match is not None:
            code = match.group(1)
        else:
            alias_match = re.search(r'\["ref:INSEE"~"\^\(([^)]+)\)\$"\]', query)
            assert alias_match is not None
            alias_codes = alias_match.group(1).split("|")
            # Rhône and Métropole de Lyon are merged back under the Data ES code 69.
            code = "69" if set(alias_codes) == {"69D", "69M"} else alias_codes[0]
        if 'relation["route"="mtb"]' in query:
            return httpx.Response(200, json=(trail_payloads or {}).get(code, overpass_payload([])))
        if calls is not None:
            calls.append(code)
        payload = payloads.get(code)
        if payload is None:
            return httpx.Response(500, text="upstream failure")
        return httpx.Response(200, json=payload)

    return httpx.Client(transport=httpx.MockTransport(handler))


def forbid_http_client() -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError(f"unexpected HTTP request: {request.url}")

    return httpx.Client(transport=httpx.MockTransport(handler))


def place_by_source(db: Session, source: str, source_id: str) -> Place:
    place = db.scalar(
        select(Place)
        .join(PlaceSource)
        .where(PlaceSource.source == source, PlaceSource.source_id == source_id)
    )
    assert place is not None
    return place


def source_row(db: Session, source: str, source_id: str) -> PlaceSource:
    row = db.scalar(
        select(PlaceSource).where(PlaceSource.source == source, PlaceSource.source_id == source_id)
    )
    assert row is not None
    return row


def seed_data_es(
    session_factory: sessionmaker[Session], tmp_path: Path, content: bytes | None = None
) -> None:
    from app.ingestion.pipeline import run_data_es

    data = content if content is not None else FIXTURE.read_bytes()
    run_data_es(session_factory, tmp_path / "cache", client=fake_csv_client(data))


def test_osm_merges_fills_empty_fields_and_never_overwrites_data_es(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    seed_data_es(session_factory, tmp_path)
    client = fake_overpass_client(
        {
            "69": overpass_payload(
                [
                    osm_node(
                        1001,
                        45.7641,
                        4.8358,
                        name="Stade Municipal",
                        leisure="pitch",
                        sport="soccer",
                        website="https://stade.example",
                        opening_hours="Mo-Fr 08:00-20:00",
                    ),
                    osm_node(
                        1002,
                        45.7800,
                        4.8600,
                        name="Skatepark du Parc",
                        leisure="skatepark",
                        **{"addr:postcode": "69001", "addr:city": "Lyon"},
                    ),
                ]
            )
        }
    )
    result = run_osm(session_factory, tmp_path / "cache", departements=["69"], client=client)
    assert result.status == "success"
    assert (result.stats.created, result.stats.merged) == (1, 1)
    db_session.expire_all()
    stade = place_by_source(db_session, "data_es", "E001")
    assert stade.name == "Terrain de football"
    assert stade.site_name == "Stade Municipal"
    assert stade.website == "https://stade.example"
    assert stade.opening_hours == "Mo-Fr 08:00-20:00"
    osm_src = source_row(db_session, "osm", "node/1001")
    assert set(osm_src.contributed_fields) >= {"website", "opening_hours"}
    assert osm_src.licence == "ODbL 1.0"
    skate = place_by_source(db_session, "osm", "node/1002")
    assert skate.city_code == "69123"
    assert skate.department_code == "69"
    assert skate.department_name == "Rhône"
    assert get_checkpoint(db_session, "osm", "dep:v3:69") is not None
    run = db_session.get(ImportRun, result.run_id)
    assert run is not None
    assert run.status == "success"


def test_osm_rerun_without_force_uses_checkpoint_and_no_http(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    seed_data_es(session_factory, tmp_path)
    payload = overpass_payload(
        [
            osm_node(
                1001,
                45.7641,
                4.8358,
                name="Stade Municipal",
                leisure="pitch",
                sport="soccer",
                website="https://stade.example",
            )
        ]
    )
    first = run_osm(
        session_factory,
        tmp_path / "cache",
        departements=["69"],
        client=fake_overpass_client({"69": payload}),
    )
    assert first.status == "success"

    second = run_osm(
        session_factory, tmp_path / "cache", departements=["69"], client=forbid_http_client()
    )
    assert second.status == "success"
    assert second.stats.to_dict() == {
        "read": 0,
        "created": 0,
        "updated": 0,
        "merged": 0,
        "skipped": 0,
        "errors": 0,
        "skip_reasons": {},
    }
    db_session.expire_all()
    place_count = db_session.scalar(select(func.count()).select_from(Place))
    source_count = db_session.scalar(select(func.count()).select_from(PlaceSource))
    assert place_count == 4
    assert source_count == 5


def test_osm_does_not_override_data_es_website_even_with_force(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    seed_data_es(
        session_factory,
        tmp_path,
        csv_bytes_with_data_es_overrides({"E001": {"equip_url": "https://data-es.example"}}),
    )
    payload = overpass_payload(
        [
            osm_node(
                1001,
                45.7641,
                4.8358,
                name="Stade Municipal",
                leisure="pitch",
                sport="soccer",
                website="https://stade.example",
            )
        ]
    )
    result = run_osm(
        session_factory,
        tmp_path / "cache",
        departements=["69"],
        client=fake_overpass_client({"69": payload}),
        force=True,
    )
    assert result.status == "success"
    db_session.expire_all()
    stade = place_by_source(db_session, "data_es", "E001")
    assert stade.website == "https://data-es.example"
    osm_src = source_row(db_session, "osm", "node/1001")
    assert "website" not in osm_src.contributed_fields


def test_osm_phone_edit_on_contributed_field_propagates(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    seed_data_es(session_factory, tmp_path)

    def payload(phone: str) -> dict[str, Any]:
        return overpass_payload(
            [
                osm_node(
                    1001,
                    45.7641,
                    4.8358,
                    name="Stade Municipal",
                    leisure="pitch",
                    sport="soccer",
                    phone=phone,
                )
            ]
        )

    first = run_osm(
        session_factory,
        tmp_path / "cache",
        departements=["69"],
        client=fake_overpass_client({"69": payload("+33 4 00 00 00 01")}),
    )
    assert first.status == "success"
    db_session.expire_all()
    stade = place_by_source(db_session, "data_es", "E001")
    assert stade.phone == "+33 4 00 00 00 01"
    assert "phone" in source_row(db_session, "osm", "node/1001").contributed_fields

    second = run_osm(
        session_factory,
        tmp_path / "cache",
        departements=["69"],
        client=fake_overpass_client({"69": payload("+33 4 00 00 00 02")}),
        force=True,
    )
    assert second.status == "success"
    assert second.stats.updated == 1
    db_session.expire_all()
    stade = place_by_source(db_session, "data_es", "E001")
    assert stade.phone == "+33 4 00 00 00 02"
    assert "phone" in source_row(db_session, "osm", "node/1001").contributed_fields


def test_osm_second_node_near_existing_osm_place_merges_into_it(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    seed_data_es(session_factory, tmp_path)
    payload = overpass_payload(
        [
            osm_node(
                1002,
                45.7800,
                4.8600,
                name="Skatepark du Parc",
                leisure="skatepark",
                **{"addr:postcode": "69001", "addr:city": "Lyon"},
            ),
            osm_node(
                1003,
                45.78004,
                4.8600,
                name="Skatepark du Parc",
                leisure="skatepark",
                **{"addr:postcode": "69001", "addr:city": "Lyon"},
            ),
        ]
    )
    result = run_osm(
        session_factory,
        tmp_path / "cache",
        departements=["69"],
        client=fake_overpass_client({"69": payload}),
    )
    assert result.status == "success"
    assert (result.stats.created, result.stats.merged) == (1, 1)
    db_session.expire_all()
    skate = place_by_source(db_session, "osm", "node/1002")
    sources = list(db_session.scalars(select(PlaceSource).where(PlaceSource.place_id == skate.id)))
    assert {source.source_id for source in sources} == {"node/1002", "node/1003"}


def test_osm_failed_department_marks_partial_and_resume_requests_only_failed(
    session_factory: sessionmaker[Session],
    tmp_path: Path,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seed_data_es(session_factory, tmp_path, csv_bytes_with_75_department())
    payload69 = overpass_payload(
        [
            osm_node(
                1002,
                45.7800,
                4.8600,
                name="Skatepark du Parc",
                leisure="skatepark",
                **{"addr:postcode": "69001", "addr:city": "Lyon"},
            )
        ]
    )
    result = run_osm(
        session_factory,
        tmp_path / "cache",
        departements=["69", "75"],
        client=fake_overpass_client({"69": payload69}),
    )
    assert result.status == "partial"
    assert result.failed_departments == ["75"]
    db_session.expire_all()
    assert get_checkpoint(db_session, "osm", "dep:v3:69") is not None
    assert get_checkpoint(db_session, "osm", "dep:v3:75") is None

    calls: list[str] = []
    resumed = run_osm(
        session_factory,
        tmp_path / "cache",
        departements=["69", "75"],
        client=fake_overpass_client({"75": overpass_payload([])}, calls),
    )
    assert calls == ["75"]
    assert resumed.status == "success"
    assert resumed.failed_departments == []


def test_osm_ambiguous_postcode_leaves_city_code_empty(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    seed_data_es(session_factory, tmp_path)
    db_session.add(
        PostalCode(
            postal_code="69001",
            insee_code="99999",
            city_name="Autre Commune",
            department_code="69",
            department_name="Rhône",
            region_code="84",
            region_name="Auvergne-Rhône-Alpes",
        )
    )
    db_session.commit()
    payload = overpass_payload(
        [
            osm_node(
                1005,
                45.8000,
                4.9000,
                name="Terrain Isolé",
                leisure="pitch",
                sport="soccer",
                **{"addr:postcode": "69001", "addr:city": "Ville Inconnue"},
            )
        ]
    )
    result = run_osm(
        session_factory,
        tmp_path / "cache",
        departements=["69"],
        client=fake_overpass_client({"69": payload}),
    )
    assert result.status == "success"
    db_session.expire_all()
    place = place_by_source(db_session, "osm", "node/1005")
    assert place.city_code is None
    assert place.city_name == "Ville Inconnue"
    assert place.department_code == "69"


def test_osm_imports_vtt_trail_and_bmx_pump_track(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    seed_data_es(session_factory, tmp_path)
    client = fake_overpass_client(
        {
            "69": overpass_payload(
                [
                    osm_node(
                        1010,
                        45.7641,
                        4.8358,
                        name="Pump track de Lyon",
                        leisure="track",
                        sport="bmx",
                    ),
                ]
            )
        },
        trail_payloads={"69": overpass_payload([osm_trail_relation(9200, "Circuit du Rhône")])},
    )
    result = run_osm(session_factory, tmp_path / "cache", departements=["69"], client=client)
    assert result.status == "success"
    db_session.expire_all()
    trail = place_by_source(db_session, "osm", "relation/9200")
    assert trail.primary_sport == "vtt"
    assert trail.sports == ["vtt"]
    assert trail.type_famille == "Sentier VTT"
    assert trail.is_active is True
    assert trail.department_code == "69"
    assert trail.city_code is None and trail.city_name is None
    assert trail.route_geometry is not None
    geom_type = db_session.scalar(
        select(func.ST_GeometryType(Place.route_geometry)).where(Place.id == trail.id)
    )
    assert geom_type == "ST_MultiLineString"
    pump = place_by_source(db_session, "osm", "node/1010")
    assert pump.primary_sport == "bmx"
    assert pump.sports == ["bmx"]
    assert get_checkpoint(db_session, "osm", "dep:v3:69") is not None


def test_osm_imports_standalone_mtb_ways_without_merging_them(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    seed_data_es(session_factory, tmp_path)
    trail_payload = overpass_payload(
        [
            osm_mtb_way(9300, "Sentier du Parc", lat=45.75, lon=4.83),
            osm_mtb_way(9301, "Sentier du Parc", lat=45.75001, lon=4.83001),
            osm_mtb_way(9302, "Sentier privé", access="private"),
        ]
    )
    client = fake_overpass_client(
        {"69": overpass_payload([])}, trail_payloads={"69": trail_payload}
    )
    result = run_osm(session_factory, tmp_path / "cache", departements=["69"], client=client)
    assert result.status == "success"
    assert (result.stats.created, result.stats.merged) == (2, 0)
    db_session.expire_all()
    first = place_by_source(db_session, "osm", "way/9300")
    second = place_by_source(db_session, "osm", "way/9301")
    assert first.id != second.id
    assert first.primary_sport == "vtt"
    assert first.type_famille == "Sentier VTT"
    assert first.route_geometry is not None
    assert second.name == "Sentier du Parc"
    assert second.route_geometry is not None
    assert (
        db_session.scalar(select(PlaceSource.id).where(PlaceSource.source_id == "way/9302")) is None
    )
    assert get_checkpoint(db_session, "osm", "dep:v3:69") is not None


def test_osm_trails_request_failure_marks_department_failed_without_checkpoint(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    seed_data_es(session_factory, tmp_path)

    def handler(request: httpx.Request) -> httpx.Response:
        query = parse_qs(request.content.decode())["data"][0]
        if 'relation["route"="mtb"]' in query:
            return httpx.Response(503, text="trails down")
        return httpx.Response(
            200,
            json=overpass_payload(
                [
                    osm_node(1011, 45.7641, 4.8358, name="Skatepark", leisure="skatepark"),
                ]
            ),
        )

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        result = run_osm(session_factory, tmp_path / "cache", departements=["69"], client=client)
    assert result.status == "failed"
    assert result.failed_departments == ["69"]
    db_session.expire_all()
    assert get_checkpoint(db_session, "osm", "dep:v3:69") is None
    assert (
        db_session.scalars(select(PlaceSource).where(PlaceSource.source_id == "node/1011")).first()
        is None
    )


def test_run_osm_without_data_es_fails_cleanly(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    result = run_osm(session_factory, tmp_path / "cache", client=fake_overpass_client({}))
    assert result.status == "failed"
    assert result.failed_departments == []
    run = db_session.get(ImportRun, result.run_id)
    assert run is not None
    assert run.status == "failed"
    assert run.error == "No Data ES departments found; run data_es first"
