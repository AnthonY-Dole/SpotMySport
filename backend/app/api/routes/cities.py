from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_session
from app.models.city import City
from app.schemas.city import CityListOut, CityOut

router = APIRouter(tags=["cities"])


@router.get("/cities", response_model=CityListOut)
def list_cities(
    session: Annotated[Session, Depends(get_session)],
    q: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
) -> CityListOut:
    stmt = select(City)
    if q is not None and q.strip():
        needle = q.strip()
        stmt = stmt.where(
            func.immutable_unaccent(func.lower(City.name)).like(
                func.concat("%", func.immutable_unaccent(func.lower(needle)), "%")
            )
        )
    statement = stmt.order_by(City.place_count.desc(), City.name.asc()).limit(limit)
    cities = session.scalars(statement).all()
    return CityListOut(
        items=[
            CityOut(
                insee_code=city.insee_code,
                name=city.name,
                department_name=city.department_name,
                lat=city.lat,
                lon=city.lon,
                place_count=city.place_count,
            )
            for city in cities
        ]
    )
