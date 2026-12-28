"""Building blocks shared by the request and response schemas."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Line = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
Paragraph = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]


class Payload(BaseModel):
    """What the browser sends. An unknown field is an error, never ignored."""

    model_config = ConfigDict(extra="forbid")


class Record(BaseModel):
    """What the API answers, read from a table row."""

    model_config = ConfigDict(from_attributes=True)
