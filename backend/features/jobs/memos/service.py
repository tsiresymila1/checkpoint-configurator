from sqlmodel import Session

from backend.core.transactions import transactional
from backend.features.jobs.memos.models import JobMemo
from backend.features.jobs.memos.schemas import Memo


def read_memo(session: Session, job_id: str, user_id: str) -> Memo:
    memo = session.get(JobMemo, (job_id, user_id))
    return Memo(text=memo.text if memo else "")


@transactional
def save_memo(session: Session, job_id: str, user_id: str, payload: Memo) -> None:
    session.merge(JobMemo(job_id=job_id, user_id=user_id, text=payload.text))
