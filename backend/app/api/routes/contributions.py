from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_session
from app.models.contribution import Contribution
from app.models.place import Place
from app.schemas.contribution import ContributionCreate, ContributionOut

router = APIRouter(tags=["contributions"])


@router.post("/contributions", response_model=ContributionOut, status_code=201)
def create_contribution(
    payload: ContributionCreate, session: Annotated[Session, Depends(get_session)]
) -> Contribution:
    if payload.place_id is not None and session.get(Place, payload.place_id) is None:
        raise HTTPException(status_code=422, detail="Unknown place_id")
    contribution = Contribution(
        kind=payload.kind,
        name=payload.name.strip(),
        message=payload.message.strip(),
        place_id=payload.place_id,
        sport=(payload.sport or "").strip() or None,
        city_name=(payload.city_name or "").strip() or None,
        address=(payload.address or "").strip() or None,
        lat=payload.lat,
        lon=payload.lon,
    )
    session.add(contribution)
    session.commit()
    session.refresh(contribution)
    return contribution
