from datetime import date

from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class JobOrder(SQLModel, table=True):
    """A material order sent to a supplier. It opens the job to them, with the files of the order only."""

    __tablename__ = "job_orders"
    id: str = Field(default_factory=new_id, primary_key=True)
    job_id: str = Field(foreign_key="jobs.id", index=True)
    supplier_id: str = Field(foreign_key="users.id", index=True)
    number: str
    title: str = ""
    status: str = "sent"
    ordered_on: date


class JobOrderFile(SQLModel, table=True):
    __tablename__ = "job_order_files"
    order_id: str = Field(foreign_key="job_orders.id", primary_key=True)
    file_id: str = Field(foreign_key="job_files.id", primary_key=True, index=True)
