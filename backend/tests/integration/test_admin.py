from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.contribution import Contribution
from app.models.place import Place, PlaceSource
from app.services import contributions as contribution_service
from app.services.admin_auth import SESSION_COOKIE, create_session
from app.services.contributions import GeocodeError, GeocodeResult

SECRET = "test-admin-secret"


@pytest.fixture
def admin_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "github_oauth_client_id", "client-id")
    monkeypatch.setattr(settings, "github_oauth_client_secret", "client-secret")
    monkeypatch.setattr(settings, "admin_session_secret", SECRET)
    monkeypatch.setattr(settings, "admin_github_login", "AnthonY-Dole")
    monkeypatch.setattr(settings, "admin_public_url", "https://example.test")


def _headers(csrf: str | None = None, secret: str = SECRET) -> dict[str, str]:
    token, session = create_session("AnthonY-Dole", secret)
    headers = {"cookie": f"{SESSION_COOKIE}={token}"}
    if csrf is not None:
        headers["X-CSRF-Token"] = csrf if csrf != "session" else session.csrf
    return headers


def _create_contribution(client: TestClient, **payload: Any) -> int:
    body = {
        "kind": "new_place",
        "name": "City stade des Lilas",
        "message": "Un city stade libre près du parc.",
        "city_name": "Lyon",
        "address": "12 rue des Lilas",
        "sport": "football",
    }
    body.update(payload)
    response = client.post(
        "/api/v1/contributions",
        headers={"X-Forwarded-For": f"198.51.100.{uuid4().int % 250 + 1}"},
        json=body,
    )
    assert response.status_code == 201
    return int(response.json()["id"])


def test_admin_page_and_unauthenticated_access(client: TestClient, admin_settings: None) -> None:
    page = client.get("/admin")
    assert page.status_code == 200
    assert "noindex" in page.text
    assert page.headers["x-frame-options"] == "DENY"
    assert client.get("/api/v1/admin/contributions").status_code == 401
    assert client.get("/api/v1/admin/session").json()["authenticated"] is False


def test_admin_login_redirects_to_github(client: TestClient, admin_settings: None) -> None:
    response = client.get("/admin/auth/login", follow_redirects=False)
    assert response.status_code == 302
    assert response.headers["location"].startswith("https://github.com/login/oauth/authorize?")
    assert (
        "redirect_uri=https%3A%2F%2Fexample.test%2Fadmin%2Fauth%2Fcallback"
        in response.headers["location"]
    )


def test_list_filters_counts_and_csrf(
    client: TestClient, db_session: Session, admin_settings: None
) -> None:
    first_id = _create_contribution(client)
    second_id = _create_contribution(client, kind="report", place_id=None)
    headers = _headers("session")
    response = client.get("/api/v1/admin/contributions", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert body["counts"] == {"pending": 2, "accepted": 0, "rejected": 0}
    all_tab = client.get("/api/v1/admin/contributions?status=", headers=headers)
    assert all_tab.status_code == 200
    assert all_tab.json()["total"] == 2

    assert (
        client.post(
            f"/api/v1/admin/contributions/{first_id}/reject", headers=_headers("bad-csrf")
        ).status_code
        == 403
    )
    rejected = client.post(
        f"/api/v1/admin/contributions/{second_id}/reject", headers=_headers("session")
    )
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "rejected"
    assert rejected.json()["reviewed_at"] is not None
    assert (
        client.post(
            f"/api/v1/admin/contributions/{second_id}/accept", headers=_headers("session")
        ).status_code
        == 409
    )
    counts = client.get("/api/v1/admin/contributions", headers=_headers()).json()["counts"]
    assert counts == {"pending": 1, "accepted": 0, "rejected": 1}


def test_accept_report_only_updates_status(
    client: TestClient, db_session: Session, admin_settings: None
) -> None:
    place_id = client.post(
        "/api/v1/contributions",
        json={
            "kind": "report",
            "name": "Stade Municipal",
            "message": "Les horaires ne sont plus bons.",
            "place_id": None,
        },
    ).json()["id"]
    response = client.post(
        f"/api/v1/admin/contributions/{place_id}/accept", headers=_headers("session")
    )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "accepted"
    assert body["place_id"] is None
    db_session.expire_all()
    assert db_session.scalar(select(Place.id)) is None


def test_accept_new_place_geocodes_creates_place_and_is_idempotent(
    client: TestClient,
    db_session: Session,
    admin_settings: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[str | None, str | None, str | None]] = []

    def fake_geocode(
        address: str | None, city_name: str | None, name: str | None, **_: Any
    ) -> GeocodeResult:
        calls.append((address, city_name, name))
        return GeocodeResult(
            lat=45.75,
            lon=4.85,
            postal_code="69003",
            city_name="Lyon",
            city_code="69123",
        )

    monkeypatch.setattr(contribution_service, "geocode_place", fake_geocode)
    contribution_id = _create_contribution(client)
    response = client.post(
        f"/api/v1/admin/contributions/{contribution_id}/accept", headers=_headers("session")
    )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "accepted"
    assert body["place_id"] is not None
    assert calls == [("12 rue des Lilas", "Lyon", "City stade des Lilas")]

    db_session.expire_all()
    place = db_session.get(Place, body["place_id"])
    assert place is not None
    assert place.name == "City stade des Lilas"
    assert place.description == "Un city stade libre près du parc."
    assert place.primary_sport == "football"
    assert place.nature == "exterieur"
    assert place.access_free is True
    source = db_session.scalar(select(PlaceSource).where(PlaceSource.place_id == place.id))
    assert source is not None
    assert source.source == "contribution"
    assert source.source_id == str(contribution_id)

    again = client.post(
        f"/api/v1/admin/contributions/{contribution_id}/accept", headers=_headers("session")
    )
    assert again.status_code == 200
    assert again.json()["place_id"] == body["place_id"]
    assert db_session.scalar(select(func.count()).select_from(Place)) == 1


def test_accept_new_place_geocode_failure_leaves_pending(
    client: TestClient,
    db_session: Session,
    admin_settings: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail_geocode(
        address: str | None, city_name: str | None, name: str | None, **_: Any
    ) -> GeocodeResult:
        raise GeocodeError("Adresse introuvable")

    monkeypatch.setattr(contribution_service, "geocode_place", fail_geocode)
    contribution_id = _create_contribution(client)
    response = client.post(
        f"/api/v1/admin/contributions/{contribution_id}/accept", headers=_headers("session")
    )
    assert response.status_code == 422
    assert response.json()["detail"] == "Adresse introuvable"
    db_session.expire_all()
    contribution = db_session.get(Contribution, contribution_id)
    assert contribution is not None
    assert contribution.status == "pending"
    assert db_session.scalar(select(func.count()).select_from(Place)) == 0
