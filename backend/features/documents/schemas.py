from pydantic import BaseModel


class DocumentRead(BaseModel):
    id: str
    name: str
    kind: str
    status: str
    detail: str
    bytes: int
