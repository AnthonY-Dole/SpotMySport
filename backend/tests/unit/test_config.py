import pytest

from app.config import Settings


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("postgres://user:pass@host/db", "postgresql+psycopg://user:pass@host/db"),
        (
            "postgresql://user:pass@host/db?sslmode=require",
            "postgresql+psycopg://user:pass@host/db?sslmode=require",
        ),
        (
            "postgresql+psycopg://user:pass@host/db",
            "postgresql+psycopg://user:pass@host/db",
        ),
    ],
)
def test_database_url_uses_psycopg_driver(url: str, expected: str) -> None:
    settings = Settings(_env_file=None, database_url=url)
    assert settings.database_url == expected


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("postgres://user:pass@host/db", "postgresql+psycopg://user:pass@host/db"),
        (
            "postgresql://user:pass@host/db?sslmode=require",
            "postgresql+psycopg://user:pass@host/db?sslmode=require",
        ),
        (
            "postgresql+psycopg://user:pass@host/db",
            "postgresql+psycopg://user:pass@host/db",
        ),
    ],
)
def test_direct_database_url_uses_psycopg_driver(url: str, expected: str) -> None:
    settings = Settings(_env_file=None, direct_database_url=url)
    assert settings.direct_database_url == expected


def test_direct_database_url_defaults_to_none() -> None:
    settings = Settings(_env_file=None)
    assert settings.direct_database_url is None
