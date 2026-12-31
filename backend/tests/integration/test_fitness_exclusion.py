from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.integration.factories import insert_place


def test_fitness_places_are_excluded_from_search_and_map(
    client: TestClient, db_session: Session
) -> None:
    insert_place(
        db_session,
        name="Salle de musculation",
        primary_sport="fitness",
        sports=["fitness"],
    )
    insert_place(db_session, name="Terrain de football")
    db_session.commit()

    search = client.get("/api/v1/places", params={"limit": 20})
    assert search.status_code == 200
    names = [item["name"] for item in search.json()["items"]]
    assert "Terrain de football" in names
    assert "Salle de musculation" not in names

    map_response = client.get(
        "/api/v1/places/map",
        params={"bbox": "4.2,45.3,4.95,45.82", "zoom": 12},
    )
    assert map_response.status_code == 200
    features = map_response.json()["features"]
    place_names = [
        feature["properties"]["name"]
        for feature in features
        if feature["properties"]["kind"] == "place"
    ]
    assert "Terrain de football" in place_names
    assert "Salle de musculation" not in place_names
