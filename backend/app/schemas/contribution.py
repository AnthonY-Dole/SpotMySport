from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ContributionCreate(BaseModel):
    kind: Literal["new_place", "report"]
    name: str = Field(min_length=2, max_length=200)
    message: str = Field(min_length=5, max_length=2000)
    place_id: int | None = Field(default=None, gt=0)
    sport: str | None = Field(default=None, max_length=80)
    city_name: str | None = Field(default=None, max_length=120)
    address: str | None = Field(default=None, max_length=300)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def require_both_coordinates(self) -> "ContributionCreate":
        if (self.lat is None) != (self.lon is None):
            raise ValueError("lat et lon doivent être fournis ensemble")
        return self


class ContributionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: Literal["new_place", "report"]
    name: str
    message: str
    place_id: int | None
    sport: str | None
    city_name: str | None
    address: str | None
    lat: float | None
    lon: float | None
    status: str
    created_at: datetime
    reviewed_at: datetime | None = None


class ContributionCounts(BaseModel):
    pending: int = 0
    accepted: int = 0
    rejected: int = 0


class ContributionAdminPage(BaseModel):
    items: list[ContributionOut]
    total: int
    counts: ContributionCounts
