from pydantic import BaseModel, Field, ConfigDict


class LayoutInput(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    length: float = Field(gt=0, le=300)
    width: float = Field(gt=0, le=200)
    height: float = Field(gt=0, le=30)
    target: int = Field(gt=0, le=100000)
    aisle: float = Field(ge=1, le=10)
    levels: int = Field(ge=1, le=12)
