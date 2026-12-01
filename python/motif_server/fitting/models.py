"""Fit report models. Certainty literals match ``MeasurementCertainty``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

Certainty = Literal["exact", "tolerance", "raster", "inferred", "unavailable"]

# Documented recovery tolerances for synthetic fixtures.
CIRCLE_RADIUS_TOLERANCE = 0.02  # ±2% of ground-truth radius
SECTOR_COUNT_TOLERANCE = 0  # must match exactly


@dataclass(frozen=True)
class FitCandidate:
    """One reconstruction hypothesis with residual and confidence."""

    id: str
    kind: str
    parameters: dict[str, Any]
    residual: float
    confidence: float
    certainty: Certainty
    geometry: dict[str, Any]

    def as_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind,
            "parameters": dict(self.parameters),
            "residual": self.residual,
            "confidence": self.confidence,
            "certainty": self.certainty,
            "geometry": self.geometry,
        }


@dataclass(frozen=True)
class FitReport:
    """Collection of ranked fit candidates for a reference."""

    schemaVersion: Literal[1] = 1
    candidates: list[FitCandidate] = field(default_factory=list)
    diagnostics: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {
            "schemaVersion": self.schemaVersion,
            "candidates": [c.as_dict() for c in self.candidates],
            "diagnostics": list(self.diagnostics),
        }

    @property
    def best(self) -> FitCandidate | None:
        return self.candidates[0] if self.candidates else None
