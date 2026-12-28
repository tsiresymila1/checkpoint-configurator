from backend.core.schemas import Line, Name, Payload, Record


class ClientWrite(Payload):
    name: Name
    city: Line = ""


class ClientRead(Record):
    id: str
    name: str
    city: str
