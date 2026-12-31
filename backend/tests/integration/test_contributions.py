from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.contribution import Contribution
from app.models.place import Place
from tests.integration.factories import insert_place


def test_create_new_place_contribution(client: TestClient) -> None:
    response = client.post(
        "/api/v1/contributions",
        json={
            "kind": "new_place",
            "name": "City stade des Lilas",
            "message": "Terrain multisports en accès libre derrière le gymnase.",
            "sport": "multisports",
            "city_name": "Lyon",
            "address": "12 rue des Lilas",
            "lat": 45.764,
            "lon": 4.8357,
        },
    )
    assert response.status_code == 201
    body = response.json()
    assert body["id"] == 1
    assert body["kind"] == "new_place"
    assert body["status"] == "pending"
    assert body["city_name"] == "Lyon"
    assert body["created_at"]


def test_create_report_contribution_trims_optional_fields(
    client: TestClient, db_session: Session
) -> None:
    place_id = insert_place(db_session)
    db_session.commit()

    response = client.post(
        "/api/v1/contributions",
        json={
            "kind": "report",
            "name": "Stade Municipal",
            "message": "Les horaires affichés ne sont plus à jour.",
            "place_id": place_id,
            "city_name": "  ",
        },
    )
    assert response.status_code == 201
    body = response.json()
    assert body["kind"] == "report"
    assert body["place_id"] == place_id
    assert body["city_name"] is None


def test_rejects_unknown_place_id(client: TestClient) -> None:
    response = client.post(
        "/api/v1/contributions",
        json={
            "kind": "report",
            "name": "Stade Municipal",
            "message": "Les horaires affichés ne sont plus à jour.",
            "place_id": 999_999,
        },
    )
    assert response.status_code == 422
    assert response.json()["detail"] == "Unknown place_id"


def test_deleting_place_keeps_contribution(client: TestClient, db_session: Session) -> None:
    place_id = insert_place(db_session)
    db_session.commit()
    response = client.post(
        "/api/v1/contributions",
        json={
            "kind": "report",
            "name": "Stade Municipal",
            "message": "Les horaires affichés ne sont plus à jour.",
            "place_id": place_id,
        },
    )
    assert response.status_code == 201

    db_session.execute(delete(Place).where(Place.id == place_id))
    db_session.commit()
    db_session.expire_all()
    contribution = db_session.scalars(select(Contribution)).one()
    assert contribution.place_id is None


def test_rejects_incomplete_and_coordinate_mismatch(client: TestClient) -> None:
    missing = client.post(
        "/api/v1/contributions",
        json={"kind": "new_place", "name": "A", "message": "Court"},
    )
    assert missing.status_code == 422

    mismatch = client.post(
        "/api/v1/contributions",
        json={
            "kind": "new_place",
            "name": "Terrain test",
            "message": "Description suffisante",
            "lat": 45.7,
        },
    )
    assert mismatch.status_code == 422
