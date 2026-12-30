from pathlib import Path

import httpx
import pytest

from app.ingestion.adapters.data_es import (
    csv_cache_path,
    download_csv,
    iter_rows,
)


def test_download_csv_caches_and_force_redownloads(tmp_path: Path) -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        assert request.url.host == "equipements.sports.gouv.fr"
        assert "User-Agent" in request.headers
        return httpx.Response(200, content=b"equip_numero;equip_nom\nE1;Terrain\n")

    client = httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True)
    path = download_csv(tmp_path, client=client)
    assert path == csv_cache_path(tmp_path)
    assert calls == 1
    assert path.read_text(encoding="utf-8").startswith("equip_numero;")

    again = download_csv(tmp_path, client=client)
    assert again == path
    assert calls == 1

    download_csv(tmp_path, force=True, client=client)
    assert calls == 2


def test_download_csv_failure_leaves_no_cache_or_partial_file(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, content=b"server error")

    client = httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True)
    with pytest.raises(httpx.HTTPStatusError):
        download_csv(tmp_path, client=client)
    cache_dir = csv_cache_path(tmp_path).parent
    assert not csv_cache_path(tmp_path).exists()
    assert not list(cache_dir.glob("*.part"))


def test_iter_rows_uses_semicolon_and_handles_bom(tmp_path: Path) -> None:
    csv_file = tmp_path / "sample.csv"
    csv_file.write_bytes("\ufeffa;b\n1;2\n3;\n".encode())
    assert list(iter_rows(csv_file)) == [
        {"a": "1", "b": "2"},
        {"a": "3", "b": ""},
    ]
