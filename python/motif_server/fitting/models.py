"""Fit report models. Certainty literals match ``MeasurementCertainty``."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

Certainty = Literal["exact", "tolerance", "raster", "inferred", "unavailable"]

# Documented recovery tolerances for synthetic fixtures.
CIRCLE_RADIUS_TOLERANCE = 0.02  # ±2% of ground-truth radius
SECTOR_COUNT_TOLERANCE = 0  # must match exactly
# Pixel tolerance when merging concentric circle centers into one shared parameter.
CONCENTRIC_CENTER_TOLERANCE = 2.0


def selection_loss(
    fidelity: float,
    complexity: float,
    symmetry: float,
    topology: float,
    *,
    use_symmetry: bool = False,
) -> float:
    """Model-selection number (lower is better). Not an aesthetic score.

    Symmetry contributes only when the caller asks for it (``use_symmetry``).
    """
    weight_symmetry = 1.0 if use_symmetry else 0.0
    return float(
        fidelity
        + 0.15 * complexity
        + weight_symmetry * symmetry
        + 1.0 * topology
    )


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
    selectionLoss: float = 0.0

    def as_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind,
            "parameters": dict(self.parameters),
            "residual": self.residual,
            "confidence": self.confidence,
            "certainty": self.certainty,
            "geometry": self.geometry,
            "selectionLoss": self.selectionLoss,
        }


@dataclass(frozen=True)
class FitReport:
    """Collection of ranked fit candidates for a reference."""

    schemaVersion: Literal[1] = 1
    candidates: list[FitCandidate] = field(default_factory=list)
    diagnostics: list[str] = field(default_factory=list)
    selectionLoss: float | None = None

    def as_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "schemaVersion": self.schemaVersion,
            "candidates": [c.as_dict() for c in self.candidates],
            "diagnostics": list(self.diagnostics),
        }
        if self.selectionLoss is not None:
            payload["selectionLoss"] = self.selectionLoss
        elif self.candidates:
            payload["selectionLoss"] = self.candidates[0].selectionLoss
        else:
            payload["selectionLoss"] = None
        return payload

    @property
    def best(self) -> FitCandidate | None:
        return self.candidates[0] if self.candidates else None
