import csv
import io
from pathlib import Path

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.ingestion import pipeline
from app.ingestion.adapters.data_es import iter_rows
from app.ingestion.pipeline import run_data_es
from app.ingestion.runs import get_checkpoint
from app.models import City, ImportRun, Place, PlaceSource, PostalCode

FIXTURE = Path("tests/fixtures/data_es_sample.csv")


def fake_csv_client(path: Path) -> httpx.Client:
    content = path.read_bytes()

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200, content=content, headers={"content-type": "text/csv; charset=utf-8"}
        )

    return httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True)


def count_places(db_session: Session) -> int:
    return db_session.scalar(select(func.count()).select_from(Place)) or 0


def count_active(db_session: Session) -> int:
    return (
        db_session.scalar(select(func.count()).select_from(Place).where(Place.is_active.is_(True)))
        or 0
    )


def test_data_es_import_creates_places_cities_and_is_idempotent(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    client = fake_csv_client(FIXTURE)
    first = run_data_es(session_factory, tmp_path, client=client)
    assert first.status == "success"
    assert first.stats.to_dict() == {
        "read": 6,
        "created": 4,
        "updated": 0,
        "merged": 0,
        "skipped": 2,
        "errors": 0,
        "skip_reasons": {"filtered": 2},
    }
    assert count_places(db_session) == 4
    assert count_active(db_session) == 3
    villes = {c.insee_code: c.place_count for c in db_session.scalars(select(City))}
    assert villes == {"69123": 1, "69266": 2}
    assert db_session.scalar(select(func.count()).select_from(PostalCode)) == 2
    run = db_session.get(ImportRun, first.run_id)
    assert run is not None
    assert run.status == "success"
    assert run.finished_at is not None
    assert get_checkpoint(db_session, "data_es", "last_batch") == {"last_source_id": "E006"}

    sources = list(db_session.scalars(select(PlaceSource)))
    assert len(sources) == 4
    assert all(
        s.source == "data_es" and s.licence == "Licence Ouverte / Etalab 2.0" for s in sources
    )

    second = run_data_es(session_factory, tmp_path, client=client)
    assert (second.stats.created, second.stats.updated) == (0, 4)
    assert second.status == "success"
    db_session.expire_all()
    assert count_places(db_session) == 4


def test_data_es_rerun_retires_missing_records(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    run_data_es(session_factory, tmp_path, client=fake_csv_client(FIXTURE))

    reduced = tmp_path / "reduced.csv"
    lines = FIXTURE.read_text(encoding="utf-8").splitlines(keepends=True)
    reduced.write_text("".join(line for line in lines if not line.startswith("E003;")))

    result = run_data_es(session_factory, tmp_path, client=fake_csv_client(reduced), force=True)
    assert result.status == "success"
    assert (result.stats.created, result.stats.updated, result.stats.skipped) == (0, 3, 2)
    db_session.expire_all()

    retired = db_session.scalar(
        select(Place.is_active).join(PlaceSource).where(PlaceSource.source_id == "E003")
    )
    assert retired is False
    assert count_places(db_session) == 4
    assert count_active(db_session) == 2
    villes = {c.insee_code: c.place_count for c in db_session.scalars(select(City))}
    assert villes == {"69123": 1, "69266": 1}


def test_data_es_groups_four_tennis_courts_into_one_place(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    reader = csv.DictReader(io.StringIO(FIXTURE.read_text(encoding="utf-8")), delimiter=";")
    fieldnames = ["inst_numero", *(reader.fieldnames or [])]
    rows = []
    for index, row in enumerate(reader, start=1):
        rows.append({"inst_numero": f"I{index:03d}", **row})
    base = next(row for row in rows if row["equip_numero"] == "E001")
    for number in range(1, 5):
        rows.append(
            {
                **base,
                "equip_numero": f"T{number}",
                "inst_numero": "I-TENNIS",
                "equip_nom": f"Court de tennis {number}",
                "inst_nom": "Tennis Club des Halles",
                "aps_name": "Tennis",
                "equip_type_name": "Court de tennis",
                "equip_type_famille": "Court de tennis",
                "equip_coordonnees": f"{45.764 + number * 0.00005}, {4.8357 + number * 0.00005}",
            }
        )
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=fieldnames, delimiter=";", lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    result = run_data_es(
        session_factory,
        tmp_path,
        client=fake_csv_client_from_bytes(output.getvalue().encode()),
    )
    assert result.status == "success"
    assert (result.stats.read, result.stats.created, result.stats.skipped) == (10, 5, 2)
    tennis = db_session.scalar(select(Place).join(PlaceSource).where(PlaceSource.source_id == "T1"))
    assert tennis is not None
    assert tennis.name == "Tennis Club des Halles"
    assert tennis.equipment_count == 4
    assert tennis.equipment_breakdown == {"Court de tennis": 4}
    labels = list(
        db_session.scalars(select(PlaceSource.source_id).where(PlaceSource.place_id == tennis.id))
    )
    assert sorted(labels) == ["T1", "T2", "T3", "T4"]


def fake_csv_client_from_bytes(content: bytes) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200, content=content, headers={"content-type": "text/csv; charset=utf-8"}
        )

    return httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True)


def test_data_es_row_error_marks_run_partial(
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    tmp_path: Path,
    db_session: Session,
) -> None:
    original = pipeline.normalize_data_es_row

    def flaky(row: dict[str, str]):  # type: ignore[no-untyped-def]
        if row.get("equip_numero") == "E006":
            raise ValueError("corrupt row")
        return original(row)

    monkeypatch.setattr(pipeline, "normalize_data_es_row", flaky)
    result = run_data_es(session_factory, tmp_path, client=fake_csv_client(FIXTURE))
    assert result.status == "partial"
    assert result.stats.errors == 1
    assert result.stats.read == 6
    assert result.stats.created == 3
    assert result.stats.skipped == 2
    run = db_session.get(ImportRun, result.run_id)
    assert run is not None
    assert run.status == "partial"
    assert run.stats["errors"] == 1
    assert count_places(db_session) == 3


def test_data_es_rows_preserve_expected_field_values(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    run_data_es(session_factory, tmp_path, client=fake_csv_client(FIXTURE))
    rows = {r["equip_numero"]: r for r in iter_rows(FIXTURE)}
    assert rows["E006"]["equip_nom"] == ""

    e001 = db_session.scalar(select(Place).join(PlaceSource).where(PlaceSource.source_id == "E001"))
    assert e001 is not None
    assert e001.name == "Terrain de football"
    assert e001.site_name == "Stade Municipal"
    assert e001.features["tribunes"] == 500
    assert e001.raw_activities == ["Football"]

    e002 = db_session.scalar(select(Place).join(PlaceSource).where(PlaceSource.source_id == "E002"))
    assert e002 is not None
    assert e002.is_active is False

    e006 = db_session.scalar(select(Place).join(PlaceSource).where(PlaceSource.source_id == "E006"))
    assert e006 is not None
    assert e006.name == "Salle Polyvalente"
