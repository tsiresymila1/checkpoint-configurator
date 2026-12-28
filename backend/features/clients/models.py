from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class Client(SQLModel, table=True):
    """A company Checkpoint works for."""

    __tablename__ = "clients"
    id: str = Field(default_factory=new_id, primary_key=True)
    name: str = Field(index=True)
    city: str = ""
    crm_id: str | None = Field(default=None, unique=True, index=True)
