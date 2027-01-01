import json
from pathlib import Path

import httpx

from app.ingestion.geocode import DataEsGeocoder


def _row(**overrides: str) -> dict[str, str]:
    row = {
        "equip_numero": "E001",
        "inst_nom": "Parc des Constellations",
        "equip_nom": "parcours santé Parc des Constellations",
        "inst_adresse": "Allée alpha du centaure",
        "inst_cp": "06610",
        "new_name": "La Gaude",
        "new_code": "06065",
    }
    row.update(overrides)
    return row


def test_geocodes_missing_coordinates_and_caches_the_result(tmp_path: Path) -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(
            200,
            json={
                "features": [
                    {
                        "properties": {
                            "score": 0.95,
                            "type": "locality",
                            "citycode": "06065",
                            "postcode": "06610",
                        },
                        "geometry": {"coordinates": [7.163144, 43.70176]},
                    }
                ]
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    geocoder = DataEsGeocoder(tmp_path, client)
    assert geocoder.geocode_row(_row()) == (43.70176, 7.163144)
    assert len(calls) == 1
    assert calls[0].url.params["citycode"] == "06065"

    assert geocoder.geocode_row(_row()) == (43.70176, 7.163144)
    assert len(calls) == 1
    geocoder.close()
    assert json.loads((tmp_path / "geocode" / "data_es.json").read_text())


def test_rejects_wrong_city_or_municipality_matches(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        del request
        return httpx.Response(
            200,
            json={
                "features": [
                    {
                        "properties": {
                            "score": 0.99,
                            "type": "municipality",
                            "citycode": "06065",
                            "postcode": "06610",
                        },
                        "geometry": {"coordinates": [7.16, 43.72]},
                    }
                ]
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    geocoder = DataEsGeocoder(tmp_path, client)
    assert geocoder.geocode_row(_row()) is None
    geocoder.close()
