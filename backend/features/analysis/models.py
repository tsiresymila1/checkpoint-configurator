from uuid import uuid4
from sqlmodel import Field, SQLModel


class Usage(SQLModel, table=True):
    __tablename__ = "usage"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    month: str = Field(index=True)
    state: str = "started"
    input_tokens: int = 0
    output_tokens: int = 0
