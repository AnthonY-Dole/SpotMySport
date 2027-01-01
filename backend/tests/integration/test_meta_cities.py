from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.ingestion.apply import refresh_reference_tables
from tests.integration.factories import insert_place


def test_meta_returns_taxonomy_and_active_type_families(
    client: TestClient, db_session: Session
) -> None:
    insert_place(db_session, type_famille="Terrain de grands jeux")
    insert_place(
        db_session,
        name="Salle de basket",
        primary_sport="basketball",
        sports=["basketball"],
        type_famille="Salle multisports",
        city_name="Villeurbanne",
        city_code="69266",
        postal_code="69100",
    )
    insert_place(db_session, type_famille="Piscine", is_active=False)
    db_session.commit()

    response = client.get("/api/v1/meta")

    assert response.status_code == 200
    body = response.json()
    assert len(body["sports"]) == 25
    assert all(sport["key"] != "fitness" for sport in body["sports"])
    assert {"key": "football", "label": "Football"} in body["sports"]
    assert {"key": "bmx", "label": "BMX"} in body["sports"]
    assert {"key": "vtt", "label": "VTT"} in body["sports"]
    assert body["type_families"] == ["Salle multisports", "Terrain de grands jeux"]
    assert body["natures"] == [
        {"key": "interieur", "label": "Intérieur"},
        {"key": "exterieur", "label": "Extérieur"},
    ]
    feature_keys = [feature["key"] for feature in body["features"]]
    assert feature_keys == ["douche", "sanitaires", "vestiaires", "eclairage", "tribunes"]
    assert {"key": "tribunes", "label": "Tribunes"} in body["features"]


def test_meta_type_families_is_empty_without_places(
    client: TestClient, db_session: Session
) -> None:
    response = client.get("/api/v1/meta")

    assert response.status_code == 200
    assert response.json()["type_families"] == []


def test_cities_search_is_accent_insensitive(client: TestClient, db_session: Session) -> None:
    insert_place(db_session)
    insert_place(db_session)
    insert_place(
        db_session,
        city_name="Écully",
        city_code="69081",
        postal_code="69130",
        lat=45.774,
        lon=4.777,
    )
    refresh_reference_tables(db_session)
    db_session.commit()

    response = client.get("/api/v1/cities", params={"q": "ecu"})

    assert response.status_code == 200
    items = response.json()["items"]
    assert [item["name"] for item in items] == ["Écully"]
    assert items[0]["department_name"] == "Rhône"
    assert items[0]["place_count"] == 1


def test_cities_orders_by_place_count_and_filters_by_name(
    client: TestClient, db_session: Session
) -> None:
    insert_place(db_session)
    insert_place(db_session)
    insert_place(
        db_session,
        city_name="Villeurbanne",
        city_code="69266",
        postal_code="69100",
        lat=45.766,
        lon=4.879,
    )
    refresh_reference_tables(db_session)
    db_session.commit()

    all_cities = client.get("/api/v1/cities").json()["items"]
    assert [(item["insee_code"], item["place_count"]) for item in all_cities] == [
        ("69123", 2),
        ("69266", 1),
    ]
    assert all_cities[0]["lat"] is not None
    assert all_cities[0]["lon"] is not None

    lyon_only = client.get("/api/v1/cities", params={"q": "lyo"}).json()["items"]
    assert len(lyon_only) == 1
    assert lyon_only[0]["insee_code"] == "69123"
    assert lyon_only[0]["place_count"] == 2


def test_cities_excludes_inactive_places(client: TestClient, db_session: Session) -> None:
    insert_place(db_session)
    insert_place(
        db_session,
        city_name="Paris",
        city_code="75056",
        postal_code="75001",
        lat=48.8566,
        lon=2.3522,
        is_active=False,
    )
    refresh_reference_tables(db_session)
    db_session.commit()

    response = client.get("/api/v1/cities")

    assert response.status_code == 200
    items = response.json()["items"]
    assert [item["insee_code"] for item in items] == ["69123"]
    assert items[0]["place_count"] == 1


def test_cities_limit_validation(client: TestClient) -> None:
    assert client.get("/api/v1/cities", params={"limit": 0}).status_code == 422
    assert client.get("/api/v1/cities", params={"limit": 51}).status_code == 422
    assert client.get("/api/v1/cities", params={"limit": 50}).status_code == 200


def test_cities_empty_database(client: TestClient, db_session: Session) -> None:
    response = client.get("/api/v1/cities")

    assert response.status_code == 200
    assert response.json() == {"items": []}
