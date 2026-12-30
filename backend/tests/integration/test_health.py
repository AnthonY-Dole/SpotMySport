from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app.main import create_app


def test_health_ok(client: TestClient) -> None:
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "database": "ok"}


def test_health_database_down() -> None:
    bad = create_engine(
        "postgresql+psycopg://nobody:nobody@127.0.0.1:1/none",
        connect_args={"connect_timeout": 1},
    )
    with TestClient(create_app(engine=bad)) as client:
        r = client.get("/api/v1/health")
    assert r.status_code == 503
    assert r.json() == {"detail": "Database unavailable"}
