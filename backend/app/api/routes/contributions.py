import hashlib
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.api.deps import get_session
from app.models.contribution import Contribution
from app.models.place import Place
from app.schemas.contribution import ContributionCreate, ContributionOut

router = APIRouter(tags=["contributions"])

_RATE_LIMITS = (
    (timedelta(minutes=10), 3, 600),
    (timedelta(hours=24), 10, 3600),
)
_DUPLICATE_WINDOW = timedelta(hours=24)
_TOO_MANY = "Trop de contributions envoyées. Réessayez plus tard."


def _client_ip(request: Request) -> str:
    for header in ("x-real-ip", "x-vercel-forwarded-for", "x-forwarded-for"):
        value = request.headers.get(header)
        if value:
            return value.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _submitter_hash(request: Request) -> str:
    return hashlib.sha256(_client_ip(request).encode("utf-8")).hexdigest()


def _enforce_submission_limits(
    session: Session, submitter_hash: str, name: str, message: str
) -> None:
    # Serialize checks per submitter so concurrent requests cannot bypass the limit.
    session.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": submitter_hash})
    now = datetime.now(UTC)
    for window, limit, retry_after in _RATE_LIMITS:
        count = (
            session.scalar(
                select(func.count())
                .select_from(Contribution)
                .where(
                    Contribution.submitter_hash == submitter_hash,
                    Contribution.created_at >= now - window,
                )
            )
            or 0
        )
        if count >= limit:
            raise HTTPException(
                status_code=429, detail=_TOO_MANY, headers={"Retry-After": str(retry_after)}
            )
    duplicate = session.scalar(
        select(Contribution.id)
        .where(
            Contribution.submitter_hash == submitter_hash,
            Contribution.name == name,
            Contribution.message == message,
            Contribution.created_at >= now - _DUPLICATE_WINDOW,
        )
        .limit(1)
    )
    if duplicate is not None:
        raise HTTPException(status_code=429, detail=_TOO_MANY, headers={"Retry-After": "3600"})


@router.post("/contributions", response_model=ContributionOut, status_code=201)
def create_contribution(
    payload: ContributionCreate,
    request: Request,
    session: Annotated[Session, Depends(get_session)],
) -> Contribution:
    if payload.place_id is not None and session.get(Place, payload.place_id) is None:
        raise HTTPException(status_code=422, detail="Unknown place_id")
    name = payload.name.strip()
    message = payload.message.strip()
    submitter_hash = _submitter_hash(request)
    _enforce_submission_limits(session, submitter_hash, name, message)
    contribution = Contribution(
        kind=payload.kind,
        name=name,
        message=message,
        place_id=payload.place_id,
        sport=(payload.sport or "").strip() or None,
        city_name=(payload.city_name or "").strip() or None,
        address=(payload.address or "").strip() or None,
        lat=payload.lat,
        lon=payload.lon,
        submitter_hash=submitter_hash,
    )
    session.add(contribution)
    session.commit()
    session.refresh(contribution)
    return contribution
