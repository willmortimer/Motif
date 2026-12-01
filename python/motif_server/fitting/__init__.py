"""Primitive and joint-sector fitting for regularized reconstruction."""

from __future__ import annotations

from motif_server.fitting.models import (
    CIRCLE_RADIUS_TOLERANCE,
    CONCENTRIC_CENTER_TOLERANCE,
    SECTOR_COUNT_TOLERANCE,
    FitCandidate,
    FitReport,
    selection_loss,
)
from motif_server.fitting.pipeline import fit_bgra, fit_prepared, fit_report_best_geometry
from motif_server.fitting.primitives import (
    fit_arc_from_points,
    fit_circle_from_points,
    fit_ellipse_from_points,
    fit_line_from_points,
    fit_polygon_from_contour,
)
from motif_server.fitting.sectors import fit_joint_sectors

__all__ = [
    "CIRCLE_RADIUS_TOLERANCE",
    "CONCENTRIC_CENTER_TOLERANCE",
    "SECTOR_COUNT_TOLERANCE",
    "FitCandidate",
    "FitReport",
    "fit_arc_from_points",
    "fit_bgra",
    "fit_circle_from_points",
    "fit_ellipse_from_points",
    "fit_joint_sectors",
    "fit_line_from_points",
    "fit_polygon_from_contour",
    "fit_prepared",
    "fit_report_best_geometry",
    "selection_loss",
]
