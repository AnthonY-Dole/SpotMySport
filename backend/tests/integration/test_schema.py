from sqlalchemy import text
from sqlalchemy.orm import Session


def test_required_tables_exist(db_session: Session) -> None:
    for table in (
        "places",
        "place_sources",
        "cities",
        "postal_codes",
        "import_runs",
        "import_checkpoints",
        "contributions",
    ):
        found = db_session.execute(text("SELECT to_regclass(:name)"), {"name": table}).scalar()
        assert found == table


def test_places_geo_and_search_indexes_exist(db_session: Session) -> None:
    rows = db_session.execute(
        text("SELECT indexdef FROM pg_indexes WHERE tablename = 'places'")
    ).scalars()
    defs = list(rows)
    assert any("USING gist" in d and "location" in d for d in defs)
    assert any("USING gist" in d and "route_geometry" in d for d in defs)
    assert any("USING gin" in d and "search_vector" in d for d in defs)


def test_search_vector_is_generated_not_triggered(db_session: Session) -> None:
    generated = db_session.execute(
        text(
            """
            SELECT is_generated
            FROM information_schema.columns
            WHERE table_name = 'places' AND column_name = 'search_vector'
            """
        )
    ).scalar()
    assert generated == "ALWAYS"
    assert (
        db_session.execute(text("SELECT to_regprocedure('places_search_vector_update()')")).scalar()
        is None
    )


def test_redundant_name_trigram_index_is_removed(db_session: Session) -> None:
    names = set(
        db_session.execute(
            text("SELECT indexname FROM pg_indexes WHERE tablename = 'places'")
        ).scalars()
    )
    assert "ix_places_name_trgm" not in names


def test_city_search_uses_accent_insensitive_trigram_index(db_session: Session) -> None:
    defs = list(
        db_session.execute(
            text("SELECT indexdef FROM pg_indexes WHERE tablename = 'cities'")
        ).scalars()
    )
    assert any("gin" in d.lower() and "immutable_unaccent" in d and "name" in d for d in defs)


def test_contributions_have_foreign_key_and_indexes(db_session: Session) -> None:
    fk = db_session.execute(
        text(
            """
            SELECT confdeltype
            FROM pg_constraint
            WHERE conrelid = 'contributions'::regclass
              AND confrelid = 'places'::regclass
              AND contype = 'f'
            """
        )
    ).scalar()
    assert fk == "n"
    names = set(
        db_session.execute(
            text("SELECT indexname FROM pg_indexes WHERE tablename = 'contributions'")
        ).scalars()
    )
    assert {"ix_contributions_place_id", "ix_contributions_status_created_at"} <= names


def test_search_vector_is_filled_on_insert_and_update(db_session: Session) -> None:
    place_id = db_session.execute(
        text(
            """
            INSERT INTO places (name, site_name, city_name, location)
            VALUES (
                'Piscine municipale', NULL, 'Lyon',
                ST_SetSRID(ST_MakePoint(4.8357, 45.7640), 4326)::geography
            )
            RETURNING id
            """
        )
    ).scalar_one()
    matched = db_session.execute(
        text(
            "SELECT search_vector @@ websearch_to_tsquery('french', 'piscine') "
            "FROM places WHERE id = :id"
        ),
        {"id": place_id},
    ).scalar()
    assert matched is True

    db_session.execute(
        text("UPDATE places SET name = 'Piscine Jean Mermoz' WHERE id = :id"),
        {"id": place_id},
    )
    old_still_matches = db_session.execute(
        text(
            "SELECT search_vector @@ websearch_to_tsquery('french', 'municipale') "
            "FROM places WHERE id = :id"
        ),
        {"id": place_id},
    ).scalar()
    new_matches = db_session.execute(
        text(
            "SELECT search_vector @@ websearch_to_tsquery('french', 'mermoz') "
            "FROM places WHERE id = :id"
        ),
        {"id": place_id},
    ).scalar()
    assert old_still_matches is False
    assert new_matches is True


def test_accent_insensitive_trigram_indexes_exist(db_session: Session) -> None:
    function = db_session.execute(
        text("SELECT to_regprocedure('immutable_unaccent(text)')")
    ).scalar()
    assert function is not None
    defs = list(
        db_session.execute(
            text("SELECT indexdef FROM pg_indexes WHERE tablename = 'places'")
        ).scalars()
    )
    assert any(
        "gin" in d.lower() and "immutable_unaccent" in d and "site_name" not in d for d in defs
    )
    assert any("gin" in d.lower() and "immutable_unaccent" in d and "site_name" in d for d in defs)
