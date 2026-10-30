from typing import Literal
from pydantic import BaseModel, Field, ConfigDict

FIELD_LABELS = {
    'length': ('Building length', 'm'), 'width': ('Building width', 'm'),
    'height': ('Clear height', 'm'), 'target': ('Target pallet capacity', 'pallets'),
    'aisle': ('Aisle width', 'm'), 'levels': ('Storage levels', 'levels'),
}

class Requirement(BaseModel):
    key: Literal['length', 'width', 'height', 'target', 'aisle', 'levels']
    value: float | None
    source: str
    page: int | None = Field(default=None, ge=1)
    evidence: str
    confirmed: bool = False

class Extraction(BaseModel):
    summary: str
    requirements: list[Requirement]
    questions: list[str]

class ProjectUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    brief: str = Field(max_length=20000)
    requirements: list[Requirement]

class AnalysisRequest(BaseModel):
    brief: str = Field(max_length=20000)
    document_ids: list[str] = Field(max_length=10)

class LayoutInput(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    length: float = Field(gt=0, le=300)
    width: float = Field(gt=0, le=200)
    height: float = Field(gt=0, le=30)
    target: int = Field(gt=0, le=100000)
    aisle: float = Field(ge=1, le=10)
    levels: int = Field(ge=1, le=12)

def generate_layout(p: LayoutInput) -> dict:
    # Concept study only: 2.7 m bays, three pallets per face, 1.1 m rack depth.
    # Every double row has an adjacent aisle; 1 m perimeter and 3.5 m end aisles.
    usable_length = max(0, p.length - 9)
    usable_width = max(0, p.width - 2)
    bays = int((usable_length + 1e-9) // 2.7)
    rows = min(40, int((usable_width + 1e-9) // (2.2 + p.aisle)))
    required_height = p.levels * 1.6 + .5
    warnings = []
    if required_height > p.height:
        warnings.append(f'{p.levels} levels need approximately {required_height:.1f} m clear height under the concept assumptions.')
    capacity = rows * bays * 6 * p.levels
    if capacity < p.target:
        warnings.append(f'The concept is {p.target - capacity:,} pallet positions below the requested capacity.')
    if not rows or not bays:
        warnings.append('The building is too small for the assumed racks and access aisles.')
    placements = [dict(x=1 + p.aisle + i * (2.2 + p.aisle), z=4.5,
                       width=2.2, length=bays * 2.7) for i in range(rows)]
    return dict(capacity=capacity, rows=rows, bays=bays, placements=placements,
                rack_height=p.levels * 1.6, warnings=warnings,
                target_met=capacity >= p.target and required_height <= p.height,
                assumptions=['Double rows with two faces and three pallets per 2.7 m bay.',
                             'Rack depth 2.2 m, perimeter clearance 1 m and end access 3.5 m.',
                             'Level pitch 1.6 m plus 0.5 m overhead clearance.',
                             'Columns, doors, loads, sprinkler clearance, throughput and fire rules are not checked.'])
