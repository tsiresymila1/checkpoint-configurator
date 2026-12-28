from pydantic import BaseModel


class DesignChoice(BaseModel):
    id: str
    name: str


class DesignRead(BaseModel):
    """A design workspace attached to the job. Its content stays private to the people it is shared with."""

    id: str
    name: str
    can_open: bool
