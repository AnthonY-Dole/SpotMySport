from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.models import ImportCheckpoint, ImportRun


@dataclass
class IngestionStats:
    read: int = 0
    created: int = 0
    updated: int = 0
    merged: int = 0
    skipped: int = 0
    errors: int = 0
    skip_reasons: dict[str, int] = field(default_factory=dict)

    def record_skip(self, reason: str) -> None:
        self.skipped += 1
        self.skip_reasons[reason] = self.skip_reasons.get(reason, 0) + 1

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def start_run(session: Session, source: str, params: dict[str, Any]) -> int:
    run = ImportRun(source=source, params=params, status="running")
    session.add(run)
    session.flush()
    return run.id


def finish_run(
    session: Session,
    run_id: int,
    status: str,
    stats: IngestionStats,
    error: str | None = None,
) -> None:
    run = session.get(ImportRun, run_id)
    if run is None:
        raise ValueError(f"Import run {run_id} not found")
    run.status = status
    run.stats = stats.to_dict()
    run.error = error
    run.finished_at = datetime.now(UTC)
    session.flush()


def get_checkpoint(session: Session, source: str, key: str) -> dict[str, Any] | None:
    checkpoint = session.get(ImportCheckpoint, {"source": source, "checkpoint_key": key})
    return dict(checkpoint.payload) if checkpoint is not None else None


def set_checkpoint(session: Session, source: str, key: str, payload: dict[str, Any]) -> None:
    statement = (
        pg_insert(ImportCheckpoint)
        .values(source=source, checkpoint_key=key, payload=payload)
        .on_conflict_do_update(
            index_elements=[ImportCheckpoint.source, ImportCheckpoint.checkpoint_key],
            set_={"payload": payload, "updated_at": func.now()},
        )
    )
    session.execute(statement)
