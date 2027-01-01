from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://spotmysport:spotmysport@localhost:5433/spotmysport"
    direct_database_url: str | None = None
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    cors_origins: str = "*"
    ingest_cache_dir: Path = Path("var/cache")
    overpass_url: str = "https://overpass-api.de/api/interpreter"
    user_agent: str = "SpotMySport/0.1 (local MVP)"
    map_cluster_max_zoom: int = 13
    map_max_features: int = 150
    map_trail_min_zoom: int = 11
    admin_github_login: str = "AnthonY-Dole"
    github_oauth_client_id: str | None = None
    github_oauth_client_secret: str | None = None
    admin_session_secret: str | None = None
    admin_public_url: str | None = None

    @field_validator("database_url", "direct_database_url", mode="before")
    @classmethod
    def _use_psycopg_driver(cls, value: object) -> object:
        if isinstance(value, str) and value.startswith(("postgres://", "postgresql://")):
            return "postgresql+psycopg://" + value.split("://", 1)[1]
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()


def cors_origin_list(settings: Settings) -> list[str]:
    origins = [origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()]
    return origins or ["*"]
