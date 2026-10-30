from functools import wraps
from sqlmodel import Session


def transactional(function=None, *, immediate=False):
    """A write service owns its transaction. First argument is the request Session.

    immediate serializes SQLite read/check/write operations (document and usage caps).
    Do not nest decorated write services or commit implicitly at HTTP response time.
    """

    def decorate(func):
        @wraps(func)
        def wrapped(session: Session, *args, **kwargs):
            try:
                if immediate and session.bind.dialect.name == "sqlite":
                    session.connection().exec_driver_sql("BEGIN IMMEDIATE")
                result = func(session, *args, **kwargs)
                session.commit()
                return result
            except Exception:
                session.rollback()
                raise

        return wrapped

    return decorate(function) if function else decorate
