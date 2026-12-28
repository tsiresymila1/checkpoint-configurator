from sqlmodel import Field, SQLModel


class AccountLink(SQLModel, table=True):
    """The link with which someone chooses their password. It works once. Only its digest is kept."""

    __tablename__ = "account_links"
    user_id: str = Field(foreign_key="users.id", primary_key=True)
    digest: str = Field(unique=True)
    expires_at: float
    first: bool = False  # this person has never chosen a password
