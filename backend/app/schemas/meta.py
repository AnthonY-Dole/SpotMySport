from pydantic import BaseModel

from app.schemas.common import LabelOut


class MetaOut(BaseModel):
    sports: list[LabelOut]
    type_families: list[str]
    natures: list[LabelOut]
    features: list[LabelOut]
