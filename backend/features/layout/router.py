from fastapi import Depends
from backend.features.auth.dependencies import configurator_access
from fastapi import APIRouter
from backend.features.layout.schemas import LayoutInput
from backend.features.layout.service import generate_layout

router = APIRouter(tags=["layout (legacy)"], dependencies=[Depends(configurator_access)])


@router.post("/layout")
def layout(payload: LayoutInput):
    return generate_layout(payload)
