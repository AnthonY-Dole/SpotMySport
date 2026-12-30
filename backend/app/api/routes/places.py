from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import PlaceFiltersDep, get_session
from app.schemas.place import PlacePage
from app.services.places import search_places

router = APIRouter(tags=["places"])


@router.get("/places", response_model=PlacePage)
def list_places(
    filters: PlaceFiltersDep,
    session: Annotated[Session, Depends(get_session)],
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> PlacePage:
    return search_places(session, filters, page=page, limit=limit)
