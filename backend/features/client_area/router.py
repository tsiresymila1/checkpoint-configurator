"""The only addresses of a client or a partner. Every change answers the whole area again."""

from typing import Annotated

from fastapi import APIRouter, Query

from backend.core.database import SessionDep
from backend.features.client_area import service
from backend.features.client_area.access import ExternalDep, MyJobId, find_my_issue
from backend.features.client_area.schemas import MyArea, SentFile
from backend.features.client_area.team import router as team
from backend.features.auth.dependencies import OwnPersonDep
from backend.features.jobs.files.content import Store, send_content
from backend.features.jobs.files.router import Piece
from backend.features.jobs.files.schemas import FileCreate, UploadId, UploadRead
from backend.features.jobs.files.service import add_file
from backend.features.jobs.files.storage import MEGABYTE
from backend.features.jobs.issues.schemas import IssueCreate, MessageWrite
from backend.features.jobs.issues.service import answer, get_photo, report_issue
from backend.features.jobs.memos.schemas import Memo
from backend.features.jobs.memos.service import read_memo, save_memo
from backend.features.jobs.orders.service import confirm_order

MAX_SENT = 100 * MEGABYTE

router = APIRouter(prefix="/my", tags=["client area"])
router.include_router(team)


@router.get("", response_model=MyArea)
def read_area(person: ExternalDep, session: SessionDep):
    return service.read_area(session, person)


@router.get("/files/{file_id}/content")
def open_file(file_id: str, person: ExternalDep, session: SessionDep, store: Store, download: bool = False):
    file = service.get_my_file(session, person, file_id)
    content = send_content(store, file.id, file.name, download)
    if download:
        name = file.name
        session.rollback()  # the write that follows opens its own transaction
        service.note_download(session, name)
    return content


@router.get("/events/{event_id}/photo")
def open_event_photo(event_id: str, person: ExternalDep, session: SessionDep, store: Store):
    event = service.get_my_event(session, person, event_id)
    return send_content(store, event.id, event.photo)


@router.get("/issues/{issue_id}/photo")
def open_issue_photo(issue_id: str, person: ExternalDep, session: SessionDep, store: Store):
    issue = get_photo(find_my_issue(session, person, issue_id))
    return send_content(store, issue.id, issue.photo)


@router.put("/uploads/{upload_id}", response_model=UploadRead)
def add_piece(
    upload_id: UploadId, offset: Annotated[int, Query(ge=0)], piece: Piece, person: ExternalDep, store: Store
):
    return UploadRead(received=store.add_piece(person.id, upload_id, offset, piece, MAX_SENT))


@router.post("/jobs/{job_id}/files", response_model=MyArea, status_code=201)
def send_file(payload: SentFile, job_id: MyJobId, person: ExternalDep, session: SessionDep, store: Store):
    add_file(session, store, person, job_id, FileCreate(**payload.model_dump()), sent_by_client=True)
    return service.read_area(session, person)


@router.post("/jobs/{job_id}/issues", response_model=MyArea, status_code=201)
def report_problem(payload: IssueCreate, job_id: MyJobId, person: ExternalDep, session: SessionDep, store: Store):
    if payload.file_id:
        service.get_my_file(session, person, payload.file_id, job_id)
        session.rollback()
    report_issue(session, store, person, job_id, payload)
    return service.read_area(session, person)


@router.post("/issues/{issue_id}/messages", response_model=MyArea, status_code=201)
def write_message(issue_id: str, payload: MessageWrite, person: ExternalDep, session: SessionDep):
    find_my_issue(session, person, issue_id)
    session.rollback()  # the write that follows opens its own transaction
    answer(session, person, issue_id, payload.text)
    return service.read_area(session, person)


@router.post("/orders/{order_id}/confirm", response_model=MyArea)
def confirm(order_id: str, person: ExternalDep, session: SessionDep):
    confirm_order(session, person.id, order_id)
    return service.read_area(session, person)


@router.get("/jobs/{job_id}/memo", response_model=Memo)
def read_my_memo(job_id: MyJobId, person: OwnPersonDep, session: SessionDep):
    return read_memo(session, job_id, person.id)


@router.put("/jobs/{job_id}/memo", response_model=Memo)
def save_my_memo(payload: Memo, job_id: MyJobId, person: OwnPersonDep, session: SessionDep):
    save_memo(session, job_id, person.id, payload)
    return payload
