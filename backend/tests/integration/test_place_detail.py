from datetime import date

from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.models.place import PlaceSource
from tests.integration.factories import insert_place, insert_place_source


def test_place_detail_returns_full_record_with_sources(
    client: TestClient, db_session: Session
) -> None:
    place_id = insert_place(
        db_session,
        name="Gymnase (Jules Renard)",
        site_name="Cité scolaire",
        lat=46.9922,
        lon=3.1601,
        primary_sport="multisports",
        sports=["multisports", "basketball"],
        type_name="Gymnase",
        type_famille="Salle multisports",
        city_name="Nevers",
        city_code="58194",
        postal_code="58000",
        department_code="58",
        department_name="Nièvre",
        region_code="27",
        region_name="Bourgogne-Franche-Comté",
        description="Gymnase municipal",
        address="1 rue Jules Renard",
        access_free=True,
        access_public=True,
        wheelchair=True,
        website="https://gym.example.org",
        phone="+33123456789",
        opening_hours="Mo-Fr 08:00-22:00",
        features={"douche": True, "tribunes": 500},
        dimensions={"longueur": 105.0},
        raw_activities=["Football", "Athlétisme"],
    )
    db_session.execute(
        update(PlaceSource)
        .where(PlaceSource.place_id == place_id, PlaceSource.source == "data_es")
        .values(source_updated_at=date(2026, 1, 15))
    )
    insert_place_source(
        db_session,
        place_id,
        source="osm",
        source_id="node/42",
        contributed_fields=["website"],
        source_updated_at=date(2026, 2, 1),
    )
    db_session.commit()

    response = client.get(f"/api/v1/places/{place_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == place_id
    assert body["name"] == "Gymnase (Jules Renard)"
    assert body["site_name"] == "Cité scolaire"
    assert body["lat"] == 46.9922
    assert body["lon"] == 3.1601
    assert body["features"] == {"douche": True, "tribunes": 500}
    assert body["dimensions"] == {"longueur": 105.0}
    assert body["raw_activities"] == ["Football", "Athlétisme"]
    assert body["website"] == "https://gym.example.org"
    assert body["phone"] == "+33123456789"
    assert body["opening_hours"] == "Mo-Fr 08:00-22:00"
    assert body["description"] == "Gymnase municipal"
    assert body["address"] == "1 rue Jules Renard"
    assert body["department_code"] == "58"
    assert body["region_name"] == "Bourgogne-Franche-Comté"
    assert body["access_public"] is True
    assert body["distance_m"] is None
    assert len(body["sources"]) == 2
    assert [source["source"] for source in body["sources"]] == ["data_es", "osm"]
    assert body["sources"][0]["licence"] == "Licence Ouverte / Etalab 2.0"
    assert body["sources"][0]["source_updated_at"] == "2026-01-15"
    assert body["sources"][1]["licence"] == "ODbL 1.0"
    assert body["sources"][1]["source_id"] == "node/42"
    assert body["sources"][1]["source_url"] == "https://www.openstreetmap.org/node/42"
    assert body["updated_at"] is not None


def test_place_detail_inactive_returns_404(client: TestClient, db_session: Session) -> None:
    place_id = insert_place(db_session, is_active=False)
    db_session.commit()

    response = client.get(f"/api/v1/places/{place_id}")

    assert response.status_code == 404
    assert response.json() == {"detail": "Place not found"}


def test_place_detail_unknown_id_returns_404(client: TestClient, db_session: Session) -> None:
    response = client.get("/api/v1/places/999999")

    assert response.status_code == 404
    assert response.json() == {"detail": "Place not found"}


def test_place_detail_defaults(client: TestClient, db_session: Session) -> None:
    place_id = insert_place(db_session)
    db_session.commit()

    response = client.get(f"/api/v1/places/{place_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["features"] == {}
    assert body["dimensions"] == {}
    assert body["website"] is None
    assert body["description"] is None
    assert body["phone"] is None
    assert body["opening_hours"] is None
    assert len(body["sources"]) == 1
    assert body["sources"][0]["source"] == "data_es"
