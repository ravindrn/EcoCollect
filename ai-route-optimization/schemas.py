
from pydantic import BaseModel, Field
from typing import Literal


class Depot(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class Bin(BaseModel):
    bin_id: str
    zone_id: str
    collection_day: int = Field(ge=1, le=5)
    fill_percentage: float = Field(ge=0, le=100)
    weight_kg: float = Field(ge=0)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    collection_status: str
    priority: Literal["LOW", "MEDIUM", "HIGH", "URGENT"]


class Tractor(BaseModel):
    tractor_id: str
    max_capacity_kg: float = Field(gt=0)
    max_distance_km: float = Field(gt=0)
    availability_status: str


class OptimizationRequest(BaseModel):
    collection_day: int = Field(ge=1, le=5)
    depot: Depot
    bins: list[Bin]
    tractors: list[Tractor]
