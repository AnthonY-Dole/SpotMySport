from pydantic import BaseModel


class LabelOut(BaseModel):
    key: str
    label: str
