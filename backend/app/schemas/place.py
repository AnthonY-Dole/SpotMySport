from pydantic import BaseModel


class PlaceSummary(BaseModel):
    id: int
    name: str
    site_name: str | None
    primary_sport: str | None
    sports: list[str]
    type_name: str | None
    type_famille: str | None
    city_name: str | None
    postal_code: str | None
    lat: float
    lon: float
    access_free: bool | None
    nature: str | None
    wheelchair: bool | None
    distance_m: float | None = None


class PlacePage(BaseModel):
    items: list[PlaceSummary]
    total: int
    page: int
    limit: int
    has_more: bool
