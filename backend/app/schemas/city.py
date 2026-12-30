from pydantic import BaseModel


class CityOut(BaseModel):
    insee_code: str
    name: str
    department_name: str | None
    lat: float | None
    lon: float | None
    place_count: int


class CityListOut(BaseModel):
    items: list[CityOut]
