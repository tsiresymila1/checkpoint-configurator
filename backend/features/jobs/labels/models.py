from secrets import token_hex

from sqlmodel import Field, SQLModel


def new_code() -> str:
    """Short, so that the squares of the QR code stay large. It opens nothing without signing in."""
    return token_hex(5).upper()


class JobLabel(SQLModel, table=True):
    """A QR code placed on the site. It opens one part of the project."""

    __tablename__ = "job_labels"
    id: str = Field(default_factory=new_code, primary_key=True)  # printed in the QR code
    job_id: str = Field(foreign_key="jobs.id", index=True)
    place: str
    tab: str
    scans: int = 0
