from backend.core.schemas import Paragraph, Payload


class Memo(Payload):
    text: Paragraph = ""
