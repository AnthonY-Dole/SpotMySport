from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_session
from app.domain.features import FEATURES
from app.domain.parsing import NATURES
from app.domain.sports import SPORTS
from app.models.place import Place
from app.schemas.common import LabelOut
from app.schemas.meta import MetaOut

router = APIRouter(tags=["meta"])


@router.get("/meta", response_model=MetaOut)
def get_meta(session: Annotated[Session, Depends(get_session)]) -> MetaOut:
    rows = session.scalars(
        select(Place.type_famille)
        .where(Place.is_active.is_(True), Place.type_famille.is_not(None))
        .distinct()
        .order_by(Place.type_famille)
    ).all()
    type_families = [row for row in rows if row is not None]
    return MetaOut(
        sports=[
            LabelOut(key=sport.key, label=sport.label) for sport in SPORTS if sport.key != "fitness"
        ],
        type_families=type_families,
        natures=[LabelOut(key=key, label=label) for key, label in NATURES],
        features=[LabelOut(key=key, label=label) for key, label in FEATURES],
    )
