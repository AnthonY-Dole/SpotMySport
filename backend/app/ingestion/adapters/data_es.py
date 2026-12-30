import csv
import os
from collections.abc import Iterator
from pathlib import Path

import httpx

from app.config import get_settings

DATA_ES_CSV_URL = (
    "https://equipements.sports.gouv.fr/api/explore/v2.1/catalog/datasets/data-es/exports/csv"
    "?delimiter=%3B"
)
DATA_ES_PORTAL_URL = "https://equipements.sports.gouv.fr"
DATA_ES_LICENCE = "Licence Ouverte / Etalab 2.0"


def csv_cache_path(cache_dir: Path) -> Path:
    return cache_dir / "data_es" / "data-es.csv"


def download_csv(
    cache_dir: Path, *, force: bool = False, client: httpx.Client | None = None
) -> Path:
    path = csv_cache_path(cache_dir)
    if path.exists() and not force:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")
    owns_client = client is None
    http = client or httpx.Client(
        follow_redirects=True,
        timeout=120.0,
        headers={"User-Agent": get_settings().user_agent},
    )
    try:
        with http.stream("GET", DATA_ES_CSV_URL) as response:
            response.raise_for_status()
            with part.open("wb") as handle:
                for chunk in response.iter_bytes():
                    handle.write(chunk)
        os.replace(part, path)
    except BaseException:
        part.unlink(missing_ok=True)
        raise
    finally:
        if owns_client:
            http.close()
    return path


def iter_rows(path: Path) -> Iterator[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle, delimiter=";")
        for row in reader:
            yield {key: (value or "") for key, value in row.items() if key is not None}
