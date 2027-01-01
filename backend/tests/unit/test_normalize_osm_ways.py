from typing import Any

from app.ingestion.normalize import normalize_osm_element


def way(
    way_id: int,
    *,
    name: str | None = None,
    geometry: list[dict[str, float]] | None = None,
    **tags: str,
) -> dict[str, Any]:
    element: dict[str, Any] = {"type": "way", "id": way_id, "tags": dict(tags)}
    if name is not None:
        element["tags"]["name"] = name
    if geometry is not None:
        element["geometry"] = geometry
    return element


def geometry(*points: tuple[float, float]) -> list[dict[str, float]]:
    return [{"lat": lat, "lon": lon} for lat, lon in points]


def test_normalize_osm_mtb_way_with_geometry() -> None:
    item = normalize_osm_element(
        way(
            501,
            name="Piste des Bouillades",
            geometry=geometry(
                (43.6, 7.0),
                (43.6, 7.0),
                (43.601, 7.001),
                (43.602, 7.002),
            ),
            highway="path",
            **{"mtb:scale": "1-", "website": "https://trail.example"},
        ),
        department_code="06",
    )
    assert item is not None
    assert item.source_id == "way/501"
    assert item.name == "Piste des Bouillades"
    assert item.primary_sport == "vtt"
    assert item.sports == ("vtt",)
    assert item.type_famille == "Sentier VTT"
    assert item.type_name == "Sentier VTT"
    assert item.nature == "exterieur"
    assert item.raw_activities == ("mtb",)
    assert item.access_free is True
    assert item.department_code == "06"
    assert item.city_code is None and item.city_name is None
    assert item.website == "https://trail.example"
    assert item.route_geometry == "MULTILINESTRING((7.0 43.6,7.001 43.601,7.002 43.602))"
    assert item.lat == (43.6 + 43.601 + 43.602) / 3
    assert item.lon == (7.0 + 7.001 + 7.002) / 3


def test_normalize_osm_mtb_way_accepts_designated_and_ref_name() -> None:
    item = normalize_osm_element(
        way(
            502,
            ref="VAS 49",
            geometry=geometry((43.6, 7.0), (43.601, 7.001)),
            highway="track",
            mtb="designated",
            fee="yes",
        )
    )
    assert item is not None
    assert item.name == "Sentier VTT VAS 49"
    assert item.access_free is False


def test_normalize_osm_mtb_way_rejects_private_or_bicycle_no() -> None:
    geometry_points = geometry((43.6, 7.0), (43.601, 7.001))
    base = {"highway": "path", "mtb:scale": "1", "name": "Prive"}
    assert (
        normalize_osm_element(way(503, geometry=geometry_points, **base, access="private")) is None
    )
    assert normalize_osm_element(way(504, geometry=geometry_points, **base, bicycle="no")) is None


def test_normalize_osm_mtb_way_requires_mtb_tags_and_valid_geometry() -> None:
    points = geometry((43.6, 7.0), (43.601, 7.001))
    assert normalize_osm_element(way(505, name="Sans tag", geometry=points, highway="path")) is None
    assert (
        normalize_osm_element(
            way(506, name="Mauvais highway", geometry=points, highway="road", **{"mtb:scale": "1"})
        )
        is None
    )
    assert (
        normalize_osm_element(
            way(
                507,
                name="Point unique",
                geometry=geometry((43.6, 7.0), (43.6, 7.0)),
                highway="path",
                **{"mtb:scale": "1"},
            )
        )
        is None
    )
