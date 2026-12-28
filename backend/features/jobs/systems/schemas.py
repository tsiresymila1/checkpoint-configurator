from backend.core.schemas import Line, Name, Paragraph, Payload, Record


class SystemWrite(Payload):
    name: Name
    quantity: Line = ""
    detail: Paragraph = ""


class SystemRead(Record):
    id: str
    name: str
    quantity: str
    detail: str
