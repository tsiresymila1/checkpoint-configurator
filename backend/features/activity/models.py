import time

from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class Activity(SQLModel, table=True):
    """Something a person did. The name is kept as it was, even when the account is deleted later."""

    __tablename__ = "activity"
    id: str = Field(default_factory=new_id, primary_key=True)
    at: float = Field(default_factory=time.time, index=True)
    person: str
    what: str
