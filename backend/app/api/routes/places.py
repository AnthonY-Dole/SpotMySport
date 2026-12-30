from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.api.deps import MapFiltersDep, PlaceFiltersDep, get_session
from app.schemas.place import PlaceDetail, PlacePage
from app.services.map import MAP_CACHE_CONTROL, build_map_feature_collection
from app.services.places import get_place, search_places

router = APIRouter(tags=["places"])


@router.get("/places", response_model=PlacePage)
def list_places(
    filters: PlaceFiltersDep,
    session: Annotated[Session, Depends(get_session)],
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> PlacePage:
    return search_places(session, filters, page=page, limit=limit)


@router.get("/places/map")
def read_places_map(
    map_filters: MapFiltersDep,
    session: Annotated[Session, Depends(get_session)],
    response: Response,
) -> dict[str, Any]:
    response.headers["Cache-Control"] = MAP_CACHE_CONTROL
    return build_map_feature_collection(session, map_filters)


@router.get("/places/{place_id}", response_model=PlaceDetail)
def read_place(place_id: int, session: Annotated[Session, Depends(get_session)]) -> PlaceDetail:
    place = get_place(session, place_id)
    if place is None:
        raise HTTPException(status_code=404, detail="Place not found")
    return place
