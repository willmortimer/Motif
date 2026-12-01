"""Regularized fitting pipeline over contours / component masks."""

from __future__ import annotations

from typing import Any

import cv2
import numpy as np

from motif_server.fitting.models import FitCandidate, FitReport
from motif_server.fitting.primitives import (
    fit_arc_from_points,
    fit_circle_from_points,
    fit_ellipse_from_points,
    fit_line_from_points,
    fit_polygon_from_contour,
)
from motif_server.fitting.sectors import fit_joint_sectors
from motif_server.imaging.prepare import PreparedImage, prepare_image


def fit_prepared(
    prepared: PreparedImage,
    *,
    allow_exact: bool | None = None,
    force_multi_candidate: bool = False,
) -> FitReport:
    """Fit primitives from a prepared foreground mask.

    When ``force_multi_candidate`` is true (noisy fixtures), certainty never
    claims ``exact`` and at least two hypotheses are retained when possible.
    """
    diagnostics: list[str] = [
        f"size={prepared.width}x{prepared.height}",
        f"background={prepared.background_mode}",
        prepared.color_space_note,
    ]
    if allow_exact is None:
        allow_exact = not force_multi_candidate

    fg = prepared.foreground.astype(np.uint8) * 255
    if not np.any(fg):
        return FitReport(candidates=[], diagnostics=diagnostics + ["empty_foreground"])

    contours, _ = cv2.findContours(fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    contours = sorted(contours, key=cv2.contourArea, reverse=True)
    diagnostics.append(f"externalContours={len(contours)}")

    candidates: list[FitCandidate] = []

    # Primary contour set for global shape fits.
    if contours:
        primary = contours[0]
        pts = primary.reshape(-1, 2)
        circle = fit_circle_from_points(pts, candidate_id="fit-circle", allow_exact=allow_exact)
        if circle is not None:
            candidates.append(circle)
        ellipse = fit_ellipse_from_points(pts, candidate_id="fit-ellipse", allow_exact=allow_exact)
        if ellipse is not None:
            candidates.append(ellipse)
        polygon = fit_polygon_from_contour(
            primary, candidate_id="fit-polygon", allow_exact=allow_exact
        )
        if polygon is not None:
            candidates.append(polygon)
        arc = fit_arc_from_points(pts, candidate_id="fit-arc", allow_exact=allow_exact)
        if arc is not None:
            candidates.append(arc)
        if len(pts) >= 2:
            line = fit_line_from_points(pts, candidate_id="fit-line", allow_exact=allow_exact)
            if line is not None and line.confidence > 0.5:
                candidates.append(line)

    # Joint rotational sectors over the full foreground.
    sectors = fit_joint_sectors(
        fg,
        candidate_id="fit-sectors",
        allow_exact=allow_exact,
    )
    if sectors is not None:
        candidates.append(sectors)

    # Extra sector hypotheses for common N when noisy / ambiguous.
    if force_multi_candidate or (sectors is not None and sectors.confidence < 0.85):
        for n in (4, 5, 6, 8):
            alt = fit_joint_sectors(
                fg,
                candidate_id=f"fit-sectors-n{n}",
                expected_count=n,
                allow_exact=False,
            )
            if alt is not None:
                candidates.append(alt)

    ranked = _rank_and_dedupe(candidates)
    if force_multi_candidate:
        ranked = [
            c
            if c.certainty != "exact"
            else FitCandidate(
                id=c.id,
                kind=c.kind,
                parameters=c.parameters,
                residual=c.residual,
                confidence=c.confidence,
                certainty="tolerance",
                geometry=c.geometry,
            )
            for c in ranked
        ]
        if len(ranked) < 2:
            # Guarantee a second hypothesis for noisy fixtures.
            ranked = _ensure_second_candidate(ranked, fg, allow_exact=False)

    diagnostics.append(f"candidates={len(ranked)}")
    return FitReport(candidates=ranked, diagnostics=diagnostics)


def fit_bgra(
    bgra: np.ndarray,
    *,
    has_icc_profile: bool = False,
    force_multi_candidate: bool = False,
) -> FitReport:
    prepared = prepare_image(bgra, has_icc_profile=has_icc_profile)
    return fit_prepared(
        prepared,
        force_multi_candidate=force_multi_candidate,
    )


def fit_report_best_geometry(report: FitReport) -> dict[str, Any]:
    best = report.best
    if best is None:
        return {
            "schemaVersion": 1,
            "id": "empty",
            "paths": [],
            "bounds": {"x": 0.0, "y": 0.0, "width": 0.0, "height": 0.0},
        }
    return best.geometry


def _rank_and_dedupe(candidates: list[FitCandidate]) -> list[FitCandidate]:
    seen: set[str] = set()
    unique: list[FitCandidate] = []
    for candidate in sorted(candidates, key=lambda c: (-c.confidence, c.residual)):
        key = f"{candidate.kind}:{_param_fingerprint(candidate)}"
        if key in seen:
            continue
        seen.add(key)
        unique.append(candidate)
    return unique


def _param_fingerprint(candidate: FitCandidate) -> str:
    params = candidate.parameters
    if candidate.kind == "circle":
        return f"r={round(float(params['radius']), 1)}"
    if candidate.kind == "sectors":
        return f"n={params.get('sectorCount')}:r={round(float(params['radius']), 1)}"
    if candidate.kind == "polygon":
        return f"v={params.get('vertexCount')}"
    if candidate.kind == "ellipse":
        radii = params.get("radii", [0, 0])
        return f"rx={round(float(radii[0]), 1)}:ry={round(float(radii[1]), 1)}"
    return candidate.id


def _ensure_second_candidate(
    ranked: list[FitCandidate],
    foreground: np.ndarray,
    *,
    allow_exact: bool,
) -> list[FitCandidate]:
    existing_kinds = {c.kind for c in ranked}
    contours, _ = cv2.findContours(
        foreground.astype(np.uint8),
        cv2.RETR_EXTERNAL,
        cv2.CHAIN_APPROX_SIMPLE,
    )
    if contours and "polygon" not in existing_kinds:
        poly = fit_polygon_from_contour(
            max(contours, key=cv2.contourArea),
            candidate_id="fit-polygon-fallback",
            allow_exact=allow_exact,
        )
        if poly is not None:
            ranked = ranked + [poly]
    if len(ranked) < 2 and "circle" not in existing_kinds and contours:
        circle = fit_circle_from_points(
            max(contours, key=cv2.contourArea).reshape(-1, 2),
            candidate_id="fit-circle-fallback",
            allow_exact=allow_exact,
        )
        if circle is not None:
            ranked = ranked + [circle]
    if len(ranked) < 2:
        # Synthetic low-confidence placeholder so noisy fixtures still expose alternatives.
        from motif_server.fitting.geometry_emit import empty_document

        ranked = ranked + [
            FitCandidate(
                id="fit-raster-fallback",
                kind="raster",
                parameters={},
                residual=1.0,
                confidence=0.1,
                certainty="raster",
                geometry=empty_document("fit-raster-fallback"),
            )
        ]
    return _rank_and_dedupe(ranked)
