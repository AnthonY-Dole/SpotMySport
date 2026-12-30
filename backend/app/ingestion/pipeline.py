import logging
from dataclasses import dataclass
from pathlib import Path

import httpx
from sqlalchemy.orm import Session, sessionmaker

from app.ingestion.adapters.data_es import download_csv, iter_rows
from app.ingestion.apply import (
    apply_data_es_place,
    refresh_reference_tables,
    retire_missing_data_es,
)
from app.ingestion.normalize import NormalizedPlace, normalize_data_es_row
from app.ingestion.runs import IngestionStats, finish_run, set_checkpoint, start_run

logger = logging.getLogger(__name__)


@dataclass
class DataEsResult:
    run_id: int
    status: str
    stats: IngestionStats


def run_data_es(
    session_factory: sessionmaker[Session],
    cache_dir: Path,
    *,
    force: bool = False,
    client: httpx.Client | None = None,
    batch_size: int = 2000,
) -> DataEsResult:
    stats = IngestionStats()
    with session_factory() as session:
        run_id = start_run(session, "data_es", {"force": force})
        session.commit()

    def flush_batch(batch: list[NormalizedPlace], batch_number: int) -> None:
        with session_factory() as session:
            for item in batch:
                outcome = apply_data_es_place(session, item)
                if outcome == "created":
                    stats.created += 1
                else:
                    stats.updated += 1
            set_checkpoint(
                session, "data_es", "last_batch", {"last_source_id": batch[-1].source_id}
            )
            session.commit()
        logger.info(
            "data_es batch %s done: %s",
            batch_number,
            stats.to_dict(),
        )

    try:
        path = download_csv(cache_dir, force=force, client=client)
        buffered: list[NormalizedPlace] = []
        seen_ids: list[str] = []
        batch_number = 0
        for row in iter_rows(path):
            stats.read += 1
            try:
                item = normalize_data_es_row(row)
            except Exception:
                stats.errors += 1
                logger.exception("data_es row failed to normalize: %r", row.get("equip_numero"))
                continue
            if item is None:
                stats.skipped += 1
                continue
            seen_ids.append(item.source_id)
            buffered.append(item)
            if len(buffered) >= batch_size:
                batch_number += 1
                flush_batch(buffered, batch_number)
                buffered = []
        if buffered:
            batch_number += 1
            flush_batch(buffered, batch_number)

        with session_factory() as session:
            if stats.errors == 0:
                retire_missing_data_es(session, seen_ids)
            if batch_number > 0:
                refresh_reference_tables(session)
            status = "partial" if stats.errors > 0 else "success"
            finish_run(session, run_id, status, stats)
            session.commit()
        return DataEsResult(run_id=run_id, status=status, stats=stats)
    except Exception as exc:
        with session_factory() as session:
            finish_run(session, run_id, "failed", stats, error=str(exc))
            session.commit()
        raise
