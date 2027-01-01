from typing import Any

import pytest
from fastapi.testclient import TestClient
from geoalchemy2 import WKTElement
from sqlalchemy import text

from tests.integration.factories import insert_place

LYON_BBOX = "4.80,45.74,4.86,45.79"
WIDE_BBOX = "4.2,45.3,4.95,45.82"


@pytest.fixture
def seed_places(db_session: Any) -> dict[str, int]:
    ids = {
        "a": insert_place(
            db_session,
            name="Stade de Lyon",
            lat=45.764,
            lon=4.8357,
            primary_sport="football",
            sports=["football"],
            type_name="Terrain de football",
            type_famille="Terrain de grands jeux",
            city_name="Lyon",
            access_free=True,
            nature="exterieur",
            features={"douche": True},
        ),
        "b": insert_place(
            db_session,
            name="Gymnase de Villeurbanne",
            lat=45.771,
            lon=4.885,
            primary_sport="basketball",
            sports=["basketball"],
            type_name="Gymnase",
            type_famille="Salle multisports",
            city_name="Villeurbanne",
            access_free=False,
            nature="interieur",
            features={},
        ),
        "c": insert_place(
            db_session,
            name="Terrain de football",
            lat=45.769,
            lon=4.842,
            primary_sport="football",
            sports=["football"],
            type_famille="Terrain de grands jeux",
            city_name="Lyon",
            access_free=False,
            features={"douche": True},
        ),
        "e": insert_place(
            db_session,
            name="Stade de Saint-Etienne",
            lat=45.70,
            lon=4.70,
            primary_sport="football",
            sports=["football"],
            type_famille="Terrain de grands jeux",
            city_name="Saint-Etienne",
            access_free=False,
            features={"douche": True},
        ),
        "inactive": insert_place(
            db_session,
            name="Stade ferme",
            lat=45.765,
            lon=4.836,
            primary_sport="football",
            sports=["football"],
            city_name="Lyon",
            features={"douche": True},
            is_active=False,
        ),
    }
    db_session.commit()
    return ids


def _place_keys(client: TestClient, params: dict[str, Any]) -> list[int]:
    response = client.get("/api/v1/places/map", params=params)
    assert response.status_code == 200
    body = response.json()
    assert body["type"] == "FeatureCollection"
    return [
        feature["properties"]["id"]
        for feature in body["features"]
        if feature["properties"]["kind"] == "place"
    ]


def test_zoom_8_returns_clusters_with_cache_header(
    client: TestClient, seed_places: dict[str, int]
) -> None:
    response = client.get(
        "/api/v1/places/map",
        params={"bbox": WIDE_BBOX, "zoom": 8},
    )
    assert response.status_code == 200
    assert response.headers["cache-control"] == "public, max-age=60"
    body = response.json()
    assert body["type"] == "FeatureCollection"
    features = body["features"]
    assert features
    assert all(feature["properties"]["kind"] == "cluster" for feature in features)
    assert sum(feature["properties"]["count"] for feature in features) == 4
    for feature in features:
        props = feature["properties"]
        assert props["primary_sport"] in {"football", "basketball"}
        assert (
            props["cell"]
            == f"{int(props['cell'].split(':')[0])}:{int(props['cell'].split(':')[1])}"
        )
        min_lon, min_lat, max_lon, max_lat = props["cell_bounds"]
        lon, lat = feature["geometry"]["coordinates"]
        assert min_lon <= lon <= max_lon
        assert min_lat <= lat <= max_lat


def test_clusters_group_sports_in_same_cell(
    client: TestClient, seed_places: dict[str, int]
) -> None:
    response = client.get(
        "/api/v1/places/map",
        params={"bbox": WIDE_BBOX, "zoom": 8},
    )
    assert response.status_code == 200
    clusters = response.json()["features"]
    assert len(clusters) == 2
    assert sorted(feature["properties"]["count"] for feature in clusters) == [1, 3]
    merged = next(feature for feature in clusters if feature["properties"]["count"] == 3)
    assert merged["properties"]["primary_sport"] == "football"


def test_cluster_centroid_is_inside_narrow_viewport(
    client: TestClient, seed_places: dict[str, int]
) -> None:
    response = client.get(
        "/api/v1/places/map",
        params={"bbox": LYON_BBOX, "zoom": 6},
    )
    assert response.status_code == 200
    features = response.json()["features"]
    assert features
    assert sum(feature["properties"]["count"] for feature in features) == 2
    for feature in features:
        lon, lat = feature["geometry"]["coordinates"]
        assert 4.80 <= lon <= 4.86
        assert 45.74 <= lat <= 45.79


def test_zoom_13_returns_places_in_bbox_with_exact_properties(
    client: TestClient, seed_places: dict[str, int]
) -> None:
    response = client.get(
        "/api/v1/places/map",
        params={"bbox": LYON_BBOX, "zoom": 13},
    )
    assert response.status_code == 200
    assert response.headers["cache-control"] == "public, max-age=60"
    features = response.json()["features"]
    assert [feature["properties"]["id"] for feature in features] == [
        seed_places["a"],
        seed_places["c"],
    ]
    for feature in features:
        assert feature["geometry"]["type"] == "Point"
        lon, lat = feature["geometry"]["coordinates"]
        assert 4.80 <= lon <= 4.86
        assert 45.74 <= lat <= 45.79
    first = features[0]["properties"]
    assert first == {
        "kind": "place",
        "id": seed_places["a"],
        "name": "Stade de Lyon",
        "primary_sport": "football",
        "type_famille": "Terrain de grands jeux",
        "access_free": True,
        "nature": "exterieur",
        "city_name": "Lyon",
    }


@pytest.mark.parametrize(
    ("filters", "expected_keys"),
    [
        ({"sport": "football"}, ["a", "c", "e"]),
        ({"q": "villeurbanne"}, ["b"]),
        ({"features": "douche"}, ["a", "c", "e"]),
        ({"access_free": "false"}, ["b", "c", "e"]),
    ],
)
def test_filters_apply_in_both_modes(
    client: TestClient,
    seed_places: dict[str, int],
    filters: dict[str, str],
    expected_keys: list[str],
) -> None:
    expected = {seed_places[key] for key in expected_keys}

    places_response = client.get(
        "/api/v1/places/map",
        params={"bbox": WIDE_BBOX, "zoom": 13, **filters},
    )
    assert places_response.status_code == 200
    place_ids = {
        feature["properties"]["id"]
        for feature in places_response.json()["features"]
        if feature["properties"]["kind"] == "place"
    }
    assert place_ids == expected

    clusters_response = client.get(
        "/api/v1/places/map",
        params={"bbox": WIDE_BBOX, "zoom": 8, **filters},
    )
    assert clusters_response.status_code == 200
    cluster_features = clusters_response.json()["features"]
    assert cluster_features
    assert all(feature["properties"]["kind"] == "cluster" for feature in cluster_features)
    assert sum(feature["properties"]["count"] for feature in cluster_features) == len(expected)


def test_radius_is_intersected_with_bbox(client: TestClient, seed_places: dict[str, int]) -> None:
    params = {
        "bbox": LYON_BBOX,
        "zoom": 13,
        "lat": 45.764,
        "lon": 4.8357,
        "radius_km": 15,
    }
    response = client.get("/api/v1/places/map", params=params)
    assert response.status_code == 200
    ids = [
        feature["properties"]["id"]
        for feature in response.json()["features"]
        if feature["properties"]["kind"] == "place"
    ]
    assert ids == [seed_places["a"], seed_places["c"]]
    assert seed_places["e"] not in ids
    assert seed_places["b"] not in ids


def test_zoom_12_clusters_points(client: TestClient, seed_places: dict[str, int]) -> None:
    response = client.get(
        "/api/v1/places/map",
        params={"bbox": LYON_BBOX, "zoom": 12},
    )
    assert response.status_code == 200
    features = response.json()["features"]
    assert features
    assert all(feature["properties"]["kind"] == "cluster" for feature in features)
    assert sum(feature["properties"]["count"] for feature in features) == 2


def test_more_than_max_features_clusters_at_high_zoom(client: TestClient, db_session: Any) -> None:
    db_session.execute(
        text(
            "INSERT INTO places (name, location, primary_sport, sports, is_active) "
            "SELECT 'P' || g, "
            "ST_SetSRID(ST_MakePoint(4.8357 + (g % 10) * 0.00001, "
            "45.764 + (g % 7) * 0.00001), 4326)::geography, "
            "'football', ARRAY['football'], true "
            "FROM generate_series(1, 151) AS g"
        )
    )
    db_session.commit()

    response = client.get(
        "/api/v1/places/map",
        params={"bbox": "4.80,45.74,4.86,45.79", "zoom": 15},
    )
    assert response.status_code == 200
    features = response.json()["features"]
    assert features
    assert all(feature["properties"]["kind"] == "cluster" for feature in features)
    assert sum(feature["properties"]["count"] for feature in features) == 151


@pytest.mark.parametrize(
    "params",
    [
        {"zoom": 8},
        {"bbox": WIDE_BBOX},
        {"bbox": WIDE_BBOX, "zoom": 2},
        {"bbox": WIDE_BBOX, "zoom": 21},
        {"bbox": "5,45,4,46", "zoom": 8},
        {"bbox": WIDE_BBOX, "zoom": 8, "features": "sauna"},
        {"bbox": "4.2,45.3", "zoom": 8},
    ],
)
def test_invalid_map_queries_return_422(client: TestClient, params: dict[str, Any]) -> None:
    response = client.get("/api/v1/places/map", params=params)
    assert response.status_code == 422
    assert "detail" in response.json()


def test_map_returns_trail_only_at_high_zoom_with_vtt_and_bmx_filters(
    client: TestClient, db_session: Any
) -> None:
    trail_id = insert_place(
        db_session,
        name="Circuit VTT",
        lat=45.77,
        lon=4.84,
        primary_sport="vtt",
        sports=["vtt"],
        type_famille="Sentier VTT",
        nature="exterieur",
        city_name=None,
        city_code=None,
        access_free=None,
        route_geometry=WKTElement(
            "MULTILINESTRING((4.83 45.76,4.835 45.765,4.84 45.77))", srid=4326
        ),
    )
    bmx_id = insert_place(
        db_session,
        name="Pump track",
        lat=45.78,
        lon=4.85,
        primary_sport="bmx",
        sports=["bmx"],
        type_famille="Skatepark",
        nature="exterieur",
    )
    db_session.commit()

    high = client.get("/api/v1/places/map", params={"bbox": WIDE_BBOX, "zoom": 13})
    assert high.status_code == 200
    features = high.json()["features"]
    trail = next(
        f
        for f in features
        if f["properties"]["id"] == trail_id and f["properties"]["kind"] == "trail"
    )
    assert trail["geometry"]["type"] == "MultiLineString"
    assert trail["geometry"]["coordinates"]
    assert trail["properties"] == {
        "kind": "trail",
        "id": trail_id,
        "name": "Circuit VTT",
        "primary_sport": "vtt",
        "type_famille": "Sentier VTT",
        "access_free": None,
        "nature": "exterieur",
        "city_name": None,
    }
    assert not any(
        f["properties"]["id"] == trail_id and f["properties"]["kind"] == "place" for f in features
    )

    low = client.get("/api/v1/places/map", params={"bbox": WIDE_BBOX, "zoom": 8})
    assert all(f["properties"]["kind"] == "cluster" for f in low.json()["features"])

    vtt_only = client.get(
        "/api/v1/places/map", params={"bbox": WIDE_BBOX, "zoom": 13, "sport": "vtt"}
    ).json()["features"]
    assert {f["properties"]["id"] for f in vtt_only} == {trail_id}
    assert {f["properties"]["kind"] for f in vtt_only} == {"trail"}
    bmx_only = client.get(
        "/api/v1/places/map", params={"bbox": WIDE_BBOX, "zoom": 13, "sport": "bmx"}
    ).json()["features"]
    assert [f["properties"]["id"] for f in bmx_only] == [bmx_id]


def test_trail_is_returned_when_geometry_intersects_bbox_outside_centroid(
    client: TestClient, db_session: Any
) -> None:
    trail_id = insert_place(
        db_session,
        name="Longue descente",
        lat=45.90,
        lon=4.84,
        primary_sport="vtt",
        sports=["vtt"],
        type_famille="Sentier VTT",
        nature="exterieur",
        city_name=None,
        city_code=None,
        access_free=True,
        route_geometry=WKTElement("MULTILINESTRING((4.84 45.75,4.84 45.78))", srid=4326),
    )
    db_session.commit()

    response = client.get("/api/v1/places/map", params={"bbox": LYON_BBOX, "zoom": 12})
    assert response.status_code == 200
    features = response.json()["features"]
    assert [f["properties"]["id"] for f in features] == [trail_id]
    assert features[0]["properties"]["kind"] == "trail"


def test_trails_stay_visible_when_points_are_clustered(
    client: TestClient, db_session: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.config import get_settings

    monkeypatch.setattr(
        "app.services.map.get_settings",
        lambda: get_settings().model_copy(update={"map_max_features": 1}),
    )
    insert_place(db_session, name="Lieu 1", lat=45.764, lon=4.8357)
    insert_place(db_session, name="Lieu 2", lat=45.765, lon=4.836)
    trail_id = insert_place(
        db_session,
        name="Sentier",
        lat=45.77,
        lon=4.84,
        primary_sport="vtt",
        sports=["vtt"],
        type_famille="Sentier VTT",
        nature="exterieur",
        city_name=None,
        city_code=None,
        access_free=True,
        route_geometry=WKTElement("MULTILINESTRING((4.83 45.76,4.835 45.765))", srid=4326),
    )
    db_session.commit()

    response = client.get("/api/v1/places/map", params={"bbox": LYON_BBOX, "zoom": 12})
    assert response.status_code == 200
    features = response.json()["features"]
    kinds = {f["properties"]["kind"] for f in features}
    assert kinds == {"cluster", "trail"}
    assert [f["properties"]["id"] for f in features if f["properties"]["kind"] == "trail"] == [
        trail_id
    ]


def test_empty_database_returns_empty_feature_collection(
    client: TestClient, db_session: Any
) -> None:
    response = client.get("/api/v1/places/map", params={"bbox": WIDE_BBOX, "zoom": 8})
    assert response.status_code == 200
    assert response.json() == {"type": "FeatureCollection", "features": []}
