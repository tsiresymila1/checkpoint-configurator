from datetime import date

from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class JobPayment(SQLModel, table=True):
    """A payment of the client. Until it is received, its stage cannot be finished. A partner never sees it."""

    __tablename__ = "job_payments"
    id: str = Field(default_factory=new_id, primary_key=True)
    job_id: str = Field(foreign_key="jobs.id", index=True)
    stage_id: str | None = Field(default=None, foreign_key="job_stages.id", index=True)
    label: str
    number: str = ""
    cents: int
    due_on: date
    paid_on: date | None = None
