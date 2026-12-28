from sqlalchemy import delete, func, update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.auth.models import AuthSession
from backend.features.auth.security import passwords
from backend.features.auth.service import public
from backend.features.users.models import User
from backend.features.users.roles import STAFF_ROLES, is_staff


def list_users(session: Session):
    return [
        public(u)
        for u in session.exec(select(User).order_by(User.created_at)).all()
        if is_staff(u.role)
    ]


@transactional
def create(session: Session, payload):
    email = str(payload.email).strip().lower()
    if session.exec(select(User).where(User.email == email)).first():
        raise ServiceError(409, "A user with this email already exists.")
    user = User(
        email=email,
        name=payload.name.strip(),
        password_hash=passwords.hash(payload.password),
        role=payload.role,
        tools=list(dict.fromkeys(payload.tools)),
    )
    session.add(user)
    try:
        session.flush()
    except IntegrityError:
        raise ServiceError(409, "A user with this email already exists.")
    return public(user)


@transactional(immediate=True)
def update_user(session: Session, user_id: str, payload):
    user = session.get(User, user_id)
    if not user or not is_staff(user.role):
        raise ServiceError(404, "User not found.")
    principal = session.info["principal"]
    if user_id == principal.id and (not payload.is_active or payload.role != "admin"):
        raise ServiceError(
            422, "You cannot deactivate or remove your own administrator access."
        )
    if (
        user.role == "admin"
        and user.is_active
        and (payload.role != "admin" or not payload.is_active)
    ):
        count = session.exec(
            select(func.count())
            .select_from(User)
            .where(User.role == "admin", User.is_active == True)
        ).one()
        if count <= 1:
            raise ServiceError(422, "At least one active administrator is required.")
    user.name, user.role, user.is_active = (
        payload.name.strip(),
        payload.role,
        payload.is_active,
    )
    user.tools = list(dict.fromkeys(payload.tools))
    if payload.new_password:
        user.password_hash = passwords.hash(payload.new_password)
    session.add(user)
    session.exec(
        delete(AuthSession).where(
            AuthSession.opened_by([user_id]),
            AuthSession.digest != session.info["session_digest"],
        )
    )
    return public(user)


@transactional(immediate=True)
def delete_users(session: Session, ids: list[str]):
    from backend.features.chat.models import (
        ChatAttachment,
        ChatCall,
        ChatMessage,
        ChatProvider,
        ChatThread,
        McpOAuthFlow,
    )
    from backend.features.jobs.models import JobAccess
    from backend.features.jobs.tasks.models import JobTask
    from backend.features.projects.models import Project, ProjectMember

    principal = session.info["principal"]
    ids = list(dict.fromkeys(ids))
    if principal.id in ids:
        raise ServiceError(422, "You cannot delete your own account.")
    users = session.exec(select(User).where(User.id.in_(ids), User.role.in_(STAFF_ROLES))).all()
    if len(users) != len(ids):
        raise ServiceError(404, "A selected user no longer exists. Refresh the list.")
    threads = session.exec(select(ChatThread).where(ChatThread.owner_id.in_(ids))).all()
    if any(t.state == "running" for t in threads):
        raise ServiceError(
            409,
            "A selected user has a running chat. Stop it before deleting the account.",
        )
    for project in session.exec(select(Project).where(Project.owner_id.in_(ids))).all():
        project.owner_id = principal.id
        session.add(project)
    session.exec(
        delete(ProjectMember).where(
            ProjectMember.user_id.in_([*ids, principal.id]),
            ProjectMember.project_id.in_(
                select(Project.id).where(Project.owner_id == principal.id)
            ),
        )
    )
    session.exec(delete(ProjectMember).where(ProjectMember.user_id.in_(ids)))
    session.exec(delete(JobAccess).where(JobAccess.user_id.in_(ids)))
    session.exec(update(JobTask).where(JobTask.assignee_id.in_(ids)).values(assignee_id=None))
    tids = [t.id for t in threads]
    session.exec(delete(ChatCall).where(ChatCall.thread_id.in_(tids)))
    session.exec(delete(ChatMessage).where(ChatMessage.thread_id.in_(tids)))
    session.exec(delete(ChatThread).where(ChatThread.id.in_(tids)))
    files = session.exec(
        select(ChatAttachment).where(ChatAttachment.owner_id.in_(ids))
    ).all()
    file_ids = [f.id for f in files]
    session.exec(delete(ChatAttachment).where(ChatAttachment.owner_id.in_(ids)))
    for connection in session.exec(select(ChatProvider)).all():
        connection.allowed_users = [
            id for id in connection.allowed_users if id not in ids
        ]
        session.add(connection)
    session.exec(delete(AuthSession).where(AuthSession.opened_by(ids)))
    session.exec(delete(McpOAuthFlow).where(McpOAuthFlow.owner_id.in_(ids)))
    session.exec(delete(User).where(User.id.in_(ids)))
    return file_ids
