from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.auth.dependencies import AdminDep, UserDep
from backend.features.lite import prices, service
from backend.features.lite.access import LiteDep, needs
from backend.features.lite.schemas import (
    ProblemRead,
    ProblemWrite,
    ProjectCard,
    ProjectRead,
    ProjectSave,
    ProjectWrite,
    ReceivedCard,
    ReceivedRead,
)

router = APIRouter(prefix="/lite", tags=["wizard lite"])


@router.get("/projects", response_model=list[ProjectCard])
def list_projects(person: LiteDep, session: SessionDep):
    return service.list_projects(session, person)


@router.post("/projects", response_model=ProjectRead, status_code=201)
def create_project(payload: ProjectWrite, person: LiteDep, session: SessionDep):
    return service.get_project(session, person, service.create_project(session, person, payload))


@router.get("/projects/{project_id}", response_model=ProjectRead)
def read_project(project_id: str, person: LiteDep, session: SessionDep):
    service.open_project(session, person, project_id)
    return service.get_project(session, person, project_id)


@router.put("/projects/{project_id}", response_model=ProjectCard)
def save_project(project_id: str, payload: ProjectSave, person: LiteDep, session: SessionDep):
    service.save_project(session, person, project_id, payload)
    return service.get_project(session, person, project_id)


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: str, person: LiteDep, session: SessionDep):
    service.delete_project(session, person, project_id)


@router.post("/projects/{project_id}/send", response_model=ProjectCard, dependencies=[needs("send")])
def send_project(project_id: str, person: LiteDep, session: SessionDep):
    """The owner gives this study to the Checkpoint team, as it is now."""
    service.send_project(session, person, project_id)
    return service.get_project(session, person, project_id)


@router.post("/projects/{project_id}/problem", status_code=204)
def report_problem(project_id: str, payload: ProblemWrite, person: LiteDep, session: SessionDep):
    """Something wrong in the tool. The study itself is not given to the team."""
    service.report_problem(session, person, project_id, payload.text)


@router.get("/problems", response_model=list[ProblemRead])
def list_problems(user: UserDep, session: SessionDep):
    return service.list_problems(session)


@router.post("/estimate", response_model=prices.Estimate, dependencies=[needs("budget")])
def estimate(quantities: prices.Quantities, person: LiteDep, session: SessionDep):
    return prices.estimate(service.get_rates(session), quantities, service.rates_saved_at(session))


@router.get("/received", response_model=list[ReceivedCard])
def list_received(user: UserDep, session: SessionDep):
    return service.list_received(session)


@router.get("/received/{project_id}", response_model=ReceivedRead)
def read_received(project_id: str, user: UserDep, session: SessionDep):
    return service.get_received(session, project_id)


@router.get("/rates", response_model=prices.Rates)
def read_rates(admin: AdminDep, session: SessionDep):
    return service.get_rates(session)


@router.put("/rates", response_model=prices.Rates)
def save_rates(rates: prices.Rates, admin: AdminDep, session: SessionDep):
    service.save_rates(session, admin, rates)
    return service.get_rates(session)
