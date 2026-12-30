import logging
import time
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.ingestion.adapters.data_es import download_csv, iter_rows
from app.ingestion.adapters.osm import (
    fetch_department,
    iter_elements,
    osm_cache_path,
)
from app.ingestion.apply import (
    apply_data_es_place,
    apply_osm_place,
    refresh_reference_tables,
    retire_missing_data_es,
)
from app.ingestion.normalize import (
    NormalizedPlace,
    normalize_data_es_row,
    normalize_osm_element,
)
from app.ingestion.runs import (
    IngestionStats,
    finish_run,
    get_checkpoint,
    set_checkpoint,
    start_run,
)
from app.models import Place, PlaceSource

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


@dataclass
class OsmResult:
    run_id: int
    status: str
    stats: IngestionStats
    failed_departments: list[str]


def _merge_stats(target: IngestionStats, source: IngestionStats) -> None:
    target.read += source.read
    target.created += source.created
    target.updated += source.updated
    target.merged += source.merged
    target.skipped += source.skipped
    target.errors += source.errors


def _apply_department(
    session_factory: sessionmaker[Session],
    code: str,
    elements: list[dict[str, object]],
) -> IngestionStats:
    local = IngestionStats(read=len(elements))
    with session_factory() as session:
        try:
            for element in elements:
                try:
                    item = normalize_osm_element(element)
                except Exception:
                    local.errors += 1
                    logger.exception("osm element failed to normalize: %r", element.get("id"))
                    continue
                if item is None:
                    local.skipped += 1
                    continue
                outcome = apply_osm_place(session, item)
                if outcome == "created":
                    local.created += 1
                elif outcome == "merged":
                    local.merged += 1
                elif outcome == "updated":
                    local.updated += 1
                else:
                    local.skipped += 1
            applied = local.created + local.merged + local.updated
            set_checkpoint(
                session, "osm", f"dep:{code}", {"elements": len(elements), "applied": applied}
            )
            session.commit()
        except Exception:
            session.rollback()
            raise
    return local


def run_osm(
    session_factory: sessionmaker[Session],
    cache_dir: Path,
    *,
    departements: Sequence[str] | None = None,
    force: bool = False,
    client: httpx.Client | None = None,
) -> OsmResult:
    stats = IngestionStats()
    failed_departments: list[str] = []
    with session_factory() as session:
        if departements is not None:
            dept_list = [str(code).strip() for code in departements if str(code).strip()]
        else:
            dept_list = [
                str(code)
                for code in session.scalars(
                    select(Place.department_code)
                    .join(PlaceSource, PlaceSource.place_id == Place.id)
                    .where(
                        PlaceSource.source == "data_es",
                        Place.department_code.is_not(None),
                    )
                    .distinct()
                    .order_by(Place.department_code)
                )
            ]
        run_id = start_run(session, "osm", {"departements": dept_list, "force": force})
        if not dept_list:
            finish_run(
                session,
                run_id,
                "failed",
                stats,
                error="No Data ES departments found; run data_es first",
            )
            session.commit()
            return OsmResult(run_id=run_id, status="failed", stats=stats, failed_departments=[])
        session.commit()

    attempted = 0
    succeeded = 0
    try:
        for code in dept_list:
            with session_factory() as session:
                if not force and get_checkpoint(session, "osm", f"dep:{code}") is not None:
                    continue
            attempted += 1
            cached = osm_cache_path(cache_dir, code).exists() and not force
            try:
                payload = fetch_department(code, cache_dir, force=force, client=client)
                elements = list(iter_elements(payload))
                local = _apply_department(session_factory, code, elements)
            except Exception:
                failed_departments.append(code)
                stats.errors += 1
                logger.exception("osm department %s failed", code)
                continue
            succeeded += 1
            _merge_stats(stats, local)
            logger.info("osm department %s done: %s", code, local.to_dict())
            if not cached:
                time.sleep(1)

        with session_factory() as session:
            refresh_reference_tables(session)
            if attempted > 0 and succeeded == 0:
                status = "failed"
                error: str | None = "All OSM departments failed"
            elif failed_departments:
                status = "partial"
                error = None
            else:
                status = "success"
                error = None
            finish_run(session, run_id, status, stats, error=error)
            session.commit()
        return OsmResult(
            run_id=run_id,
            status=status,
            stats=stats,
            failed_departments=failed_departments,
        )
    except Exception as exc:
        with session_factory() as session:
            finish_run(session, run_id, "failed", stats, error=str(exc))
            session.commit()
        raise


def run_all(
    session_factory: sessionmaker[Session],
    cache_dir: Path,
    *,
    departements: Sequence[str] | None = None,
    force: bool = False,
    client: httpx.Client | None = None,
) -> tuple[DataEsResult, OsmResult]:
    data_es_result = run_data_es(session_factory, cache_dir, force=force)
    osm_result = run_osm(
        session_factory,
        cache_dir,
        departements=departements,
        force=force,
        client=client,
    )
    return data_es_result, osm_result
