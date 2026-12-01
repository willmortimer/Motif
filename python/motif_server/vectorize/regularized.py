"""Regularized strategy: fit primitives from contours / component masks.

This is not a second rasterizer. It consumes a prepared foreground (and
optionally segment contours) and emits geometry JSON plus a fit report.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from motif_server.fitting.models import FitReport
from motif_server.fitting.pipeline import fit_bgra, fit_report_best_geometry
from motif_server.imaging.prepare import prepare_image
from motif_server.imaging.segment import segment_prepared


@dataclass(frozen=True)
class RegularizedTraceResult:
    report: FitReport
    geometry: dict
    implementation: str
    component_count: int


def trace_regularized(
    bgra: np.ndarray,
    *,
    has_icc_profile: bool = False,
    force_multi_candidate: bool = False,
) -> RegularizedTraceResult:
    """Segment-aware primitive fitting over a BGRA raster."""
    prepared = prepare_image(bgra, has_icc_profile=has_icc_profile)
    segmented = segment_prepared(prepared)
    report = fit_bgra(
        bgra,
        has_icc_profile=has_icc_profile,
        force_multi_candidate=force_multi_candidate,
    )
    # Prefer the joint sector / circle geometry already ranked in the report.
    geometry = fit_report_best_geometry(report)
    return RegularizedTraceResult(
        report=report,
        geometry=geometry,
        implementation="motif_server.fitting/regularized",
        component_count=len(segmented.components),
    )
