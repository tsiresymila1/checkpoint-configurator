"""Compatibility imports for existing consumers. New code imports its feature directly."""

from backend.features.projects.schemas import Requirement, ProjectUpdate
from backend.features.analysis.schemas import Extraction, AnalysisRequest
from backend.features.layout.schemas import LayoutInput
from backend.features.layout.service import generate_layout
