import importlib.util
from pathlib import Path
from typing import Any

from sqlalchemy import select, text

from app.models import Place
from tests.integration.factories import insert_place


def _load_migration() -> Any:
    path = Path(__file__).resolve().parents[2] / "alembic/versions/0004_vtt_trails.py"
    spec = importlib.util.spec_from_file_location("migration_0004", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_route_geometry_column_is_nullable_multilinestring(db_session: Any) -> None:
    row = db_session.execute(
        text(
            "SELECT type, srid FROM geometry_columns "
            "WHERE f_table_name = 'places' AND f_geometry_column = 'route_geometry'"
        )
    ).one()
    assert row.type == "MULTILINESTRING"
    assert row.srid == 4326


def test_migration_reclassifies_old_bmx_places_without_touching_active_flag(
    db_session: Any,
) -> None:
    migration = _load_migration()
    old_bmx = insert_place(
        db_session,
        name="Ancien pump track",
        lat=45.1,
        lon=4.1,
        primary_sport="cyclisme",
        sports=["cyclisme"],
        raw_activities=["Bicross (BMX)"],
        is_active=True,
    )
    old_fallback = insert_place(
        db_session,
        name="Piste",
        lat=45.2,
        lon=4.2,
        primary_sport="athletisme",
        sports=["athletisme", "skatepark"],
        raw_activities=["skateboard", "bmx"],
        is_active=False,
    )
    untouched = insert_place(
        db_session,
        name="Terrain",
        lat=45.3,
        lon=4.3,
        primary_sport="football",
        sports=["football"],
        raw_activities=["Football"],
        is_active=True,
    )
    db_session.commit()
    db_session.execute(text(migration.BMX_RECLASSIFY_SQL))
    db_session.commit()
    db_session.expire_all()
    places = {place.id: place for place in db_session.scalars(select(Place))}
    assert places[old_bmx].primary_sport == "bmx"
    assert places[old_bmx].sports == ["bmx"]
    assert places[old_bmx].is_active is True
    assert places[old_fallback].primary_sport == "bmx"
    assert places[old_fallback].sports == ["bmx", "skatepark"]
    assert places[old_fallback].is_active is False
    assert places[untouched].primary_sport == "football"
    assert places[untouched].sports == ["football"]
