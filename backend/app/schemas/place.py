from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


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
    equipment_count: int = 1
    equipment_breakdown: dict[str, int] = Field(default_factory=dict)
    distance_m: float | None = None


class PlacePage(BaseModel):
    items: list[PlaceSummary]
    total: int
    page: int
    limit: int
    has_more: bool


class PlaceSourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    source: Literal["data_es", "osm"]
    source_id: str
    source_updated_at: date | None
    licence: str
    source_url: str


class PlaceDetail(PlaceSummary):
    description: str | None = None
    address: str | None = None
    department_code: str | None = None
    department_name: str | None = None
    region_name: str | None = None
    website: str | None = None
    phone: str | None = None
    opening_hours: str | None = None
    access_public: bool | None = None
    raw_activities: list[str]
    features: dict[str, Any]
    dimensions: dict[str, Any]
    sources: list[PlaceSourceOut]
    updated_at: datetime
