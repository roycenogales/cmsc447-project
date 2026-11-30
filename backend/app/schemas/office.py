from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints

OfficeName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class OfficeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class OfficeIn(BaseModel):
    """Body for creating or renaming a department."""

    name: OfficeName
