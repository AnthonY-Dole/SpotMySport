import pytest

from tests.integration.factories import insert_place


def seed_search_places(session):
    football = insert_place(
        session,
        name="Terrain de football",
        lat=45.764,
        lon=4.8357,
        features={"douche": True, "eclairage": True, "tribunes": 500},
        wheelchair=True,
    )
    basketball = insert_place(
        session,
        name="Gymnase de basket",
        lat=45.7719,
        lon=4.8902,
        primary_sport="basketball",
        sports=["basketball"],
        type_famille="Salle multisports",
        features={"douche": True},
        access_free=False,
        city_name="Villeurbanne",
        city_code="69266",
        postal_code="69100",
    )
    inactive = insert_place(
        session,
        name="Piscine fermée",
        lat=45.75,
        lon=4.85,
        primary_sport="natation",
        sports=["natation"],
        type_famille="Piscine",
        is_active=False,
    )
    football_synthetic = insert_place(
        session,
        name="Terrain de football synthétique",
        lat=45.77,
        lon=4.84,
        features={"douche": True},
    )
    pool = insert_place(
        session,
        name="Piscine Jean Mermoz",
        lat=45.732,
        lon=4.86,
        primary_sport="natation",
        sports=["natation"],
        type_famille="Piscine",
        access_free=False,
    )
    session.commit()
    return football, basketball, inactive, football_synthetic, pool


def get_places(client, **params):
    response = client.get("/api/v1/places", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_default_listing_paginates_and_excludes_inactive_places(client, db_session):
    _, _, inactive, _, _ = seed_search_places(db_session)

    page_one = get_places(client, limit=2)
    assert page_one["total"] == 4
    assert page_one["page"] == 1
    assert page_one["limit"] == 2
    assert page_one["has_more"] is True
    assert [item["name"] for item in page_one["items"]] == [
        "Gymnase de basket",
        "Piscine Jean Mermoz",
    ]
    assert all(item["id"] != inactive for item in page_one["items"])

    gymnase = page_one["items"][0]
    assert gymnase["lat"] == pytest.approx(45.7719)
    assert gymnase["lon"] == pytest.approx(4.8902)
    assert gymnase["city_name"] == "Villeurbanne"
    assert gymnase["access_free"] is False
    assert gymnase["distance_m"] is None
    assert set(gymnase) >= {
        "id",
        "name",
        "site_name",
        "primary_sport",
        "sports",
        "type_name",
        "type_famille",
        "city_name",
        "postal_code",
        "lat",
        "lon",
        "access_free",
        "nature",
        "wheelchair",
        "distance_m",
    }

    page_two = get_places(client, limit=2, page=2)
    assert [item["name"] for item in page_two["items"]] == [
        "Terrain de football",
        "Terrain de football synthétique",
    ]
    assert page_two["has_more"] is False


def test_text_search_matches_name_and_city_but_not_inactive(client, db_session):
    _, basketball, inactive, _, pool = seed_search_places(db_session)

    by_name = get_places(client, q="gymnase")
    assert [item["id"] for item in by_name["items"]] == [basketball]

    by_city = get_places(client, q="villeurbanne")
    assert [item["id"] for item in by_city["items"]] == [basketball]

    by_pool = get_places(client, q="piscine")
    assert [item["id"] for item in by_pool["items"]] == [pool]
    assert inactive not in [item["id"] for item in by_pool["items"]]


def test_text_search_is_accent_insensitive(client, db_session):
    velodrome = insert_place(db_session, name="Vélodrome municipal")
    db_session.commit()

    body = get_places(client, q="velodrome")
    assert [item["id"] for item in body["items"]] == [velodrome]


def test_filters_by_sport_city_type_access_and_wheelchair(client, db_session):
    football, basketball, _, football_synthetic, pool = seed_search_places(db_session)

    assert {item["id"] for item in get_places(client, sport="football")["items"]} == {
        football,
        football_synthetic,
    }
    assert [item["id"] for item in get_places(client, sport="basketball")["items"]] == [basketball]
    assert {item["id"] for item in get_places(client, city_code="69123")["items"]} == {
        football,
        football_synthetic,
        pool,
    }
    assert [
        item["id"] for item in get_places(client, type_famille="Salle multisports")["items"]
    ] == [basketball]
    assert {item["id"] for item in get_places(client, access_free="false")["items"]} == {
        basketball,
        pool,
    }
    assert [item["id"] for item in get_places(client, wheelchair="true")["items"]] == [football]


def test_sport_filter_matches_any_sport_of_multisport_place(client, db_session):
    _, basketball, _, _, _ = seed_search_places(db_session)
    mixed = insert_place(
        db_session,
        name="Complexe mixte",
        lat=45.76,
        lon=4.83,
        primary_sport="football",
        sports=["football", "basketball"],
        type_famille="Complexe sportif",
    )
    db_session.commit()

    ids = {item["id"] for item in get_places(client, sport="basketball")["items"]}
    assert ids == {basketball, mixed}


def test_multi_sport_filter_returns_union(client, db_session):
    football, basketball, _, football_synthetic, _ = seed_search_places(db_session)

    result = get_places(client, sports="football,basketball")
    assert {item["id"] for item in result["items"]} == {
        football,
        basketball,
        football_synthetic,
    }
    assert result["total"] == 3

    assert get_places(client, sports="football, basketball,football")["total"] == 3
    assert get_places(client, sport="football", sports="basketball")["total"] == 3


def test_features_filter_requires_all_requested_features(client, db_session):
    football, _, _, _, _ = seed_search_places(db_session)

    only_both = get_places(client, features="douche,eclairage")
    assert [item["id"] for item in only_both["items"]] == [football]

    assert get_places(client, features="douche")["total"] == 3


def test_bbox_filter_keeps_places_inside_viewport(client, db_session):
    football, _, _, football_synthetic, _ = seed_search_places(db_session)

    body = get_places(client, bbox="4.82,45.75,4.86,45.78")
    assert {item["id"] for item in body["items"]} == {football, football_synthetic}


def test_radius_filter_returns_distance_sorted_places(client, db_session):
    football, _, _, football_synthetic, _ = seed_search_places(db_session)

    body = get_places(client, lat="45.764", lon="4.8357", radius_km="2")
    assert [item["id"] for item in body["items"]] == [football, football_synthetic]
    first, second = body["items"]
    assert first["distance_m"] == pytest.approx(0, abs=0.5)
    assert 500 < second["distance_m"] < 1200
    assert second["distance_m"] > first["distance_m"]


def test_text_search_orders_relevance_before_distance(client, db_session):
    _, _, _, _, pool = seed_search_places(db_session)
    closer = insert_place(
        db_session,
        name="Piscine",
        lat=45.764,
        lon=4.8357,
        primary_sport="natation",
        sports=["natation"],
        type_famille="Piscine",
        city_name="Villeurbanne",
        city_code="69266",
        postal_code="69100",
    )
    db_session.commit()

    body = get_places(
        client,
        q="piscine lyon",
        lat="45.764",
        lon="4.8357",
        radius_km="10",
    )
    assert [item["id"] for item in body["items"]] == [pool, closer]
    assert body["items"][0]["distance_m"] > body["items"][1]["distance_m"]
    assert body["items"][1]["distance_m"] == pytest.approx(0, abs=0.5)


def test_page_beyond_last_returns_empty_page(client, db_session):
    seed_search_places(db_session)

    body = get_places(client, page=10, limit=2)
    assert body == {"items": [], "total": 4, "page": 10, "limit": 2, "has_more": False}


@pytest.mark.parametrize(
    "params",
    [
        {"lat": 45.7},
        {"lat": 45.7, "lon": 4.8, "radius_km": 51},
        {"features": "sauna"},
        {"bbox": "1,2,3"},
        {"bbox": "5,45,4,46"},
        {"bbox": "4,46,5,45"},
        {"limit": 51},
    ],
)
def test_invalid_search_params_return_422_with_detail(client, db_session, params):
    seed_search_places(db_session)

    response = client.get("/api/v1/places", params=params)
    assert response.status_code == 422
    assert response.json()["detail"]


def test_empty_database_returns_empty_page(client, db_session):
    assert get_places(client) == {
        "items": [],
        "total": 0,
        "page": 1,
        "limit": 20,
        "has_more": False,
    }
