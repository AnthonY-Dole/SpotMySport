from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://spotmysport:spotmysport@localhost:5433/spotmysport"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    cors_origins: str = "*"
    ingest_cache_dir: Path = Path("var/cache")
    overpass_url: str = "https://overpass-api.de/api/interpreter"
    user_agent: str = "SpotMySport/0.1 (local MVP)"
    map_cluster_max_zoom: int = 11
    map_max_features: int = 1500


@lru_cache
def get_settings() -> Settings:
    return Settings()


def cors_origin_list(settings: Settings) -> list[str]:
    origins = [origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()]
    return origins or ["*"]
