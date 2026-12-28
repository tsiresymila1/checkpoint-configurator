from sqlmodel import Field, SQLModel


class JobMemo(SQLModel, table=True):
    """The private note of one person on one job. Nobody else reads it, not even the team."""

    __tablename__ = "job_memos"
    job_id: str = Field(foreign_key="jobs.id", primary_key=True)
    user_id: str = Field(foreign_key="users.id", primary_key=True, index=True)
    text: str = ""
