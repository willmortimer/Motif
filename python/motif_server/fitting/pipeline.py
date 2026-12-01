"""Regularized fitting pipeline over contours / component masks.

Fits each meaningful scene contour (outer, hole, island). A ring is an
annulus (circle + hole), not a filled disk; islands are separate primitives.
Concentric circles share one center parameter.
"""

from __future__ import annotations

from dataclasses import replace
from typing import Any

import numpy as np

from motif_server.fitting.geometry_emit import bounds_from_points, composition_document
from motif_server.fitting.models import (
    CONCENTRIC_CENTER_TOLERANCE,
    Certainty,
    FitCandidate,
    FitReport,
    selection_loss,
)
from motif_server.fitting.primitives import (
    fit_arc_from_points,
    fit_circle_from_points,
    fit_ellipse_from_points,
    fit_line_from_points,
    fit_polygon_from_contour,
)
from motif_server.fitting.sectors import fit_joint_sectors
from motif_server.imaging.prepare import PreparedImage, prepare_image
from motif_server.imaging.segment import SceneRecord, segment_prepared


def fit_prepared(
    prepared: PreparedImage,
    *,
    allow_exact: bool | None = None,
    use_symmetry: bool = False,
    force_multi_candidate: bool = False,
) -> FitReport:
    """Fit primitives from a prepared foreground mask and its scene contours.

    ``force_multi_candidate`` is accepted for call-site compatibility but does
    not invent placeholder candidates. One defensible hypothesis may be the
    entire report; uncertainty is recorded via residual/certainty/selectionLoss.
    """
    del force_multi_candidate  # no synthetic second-candidate behavior
    diagnostics: list[str] = [
        f"size={prepared.width}x{prepared.height}",
        f"background={prepared.background_mode}",
        prepared.color_space_note,
    ]
    if allow_exact is None:
        allow_exact = True

    fg = prepared.foreground.astype(np.uint8) * 255
    if not np.any(fg):
        return FitReport(
            candidates=[],
            diagnostics=diagnostics + ["empty_foreground"],
            selectionLoss=None,
        )

    segmented = segment_prepared(prepared)
    scene = segmented.scene
    diagnostics.append(f"sceneContours={len(scene.contours)}")
    diagnostics.append(
        "roles="
        + ",".join(
            f"{role}:{sum(1 for c in scene.contours if c.role == role)}"
            for role in ("outer", "hole", "island")
        )
    )

    candidates: list[FitCandidate] = []

    composition = _fit_scene_composition(
        scene,
        allow_exact=allow_exact,
        use_symmetry=use_symmetry,
    )
    if composition is not None:
        candidates.append(composition)

    # Alternate single-contour hypotheses on each meaningful contour.
    for contour in scene.contours:
        if contour.role not in {"outer", "hole", "island"}:
            continue
        if len(contour.points) < 5:
            continue
        pts = np.asarray(contour.points, dtype=np.float64)
        opencv_contour = pts.reshape(-1, 1, 2).astype(np.float32)
        prefix = f"fit-{contour.role}-{contour.componentId}"
        for fitted in _primitive_hypotheses(
            pts,
            opencv_contour,
            prefix=prefix,
            allow_exact=allow_exact,
        ):
            candidates.append(
                _with_selection_loss(
                    fitted,
                    scene=scene,
                    hypothesized_holes=1 if contour.role == "hole" else 0,
                    hypothesized_islands=1 if contour.role == "island" else 0,
                    hypothesized_outers=1 if contour.role == "outer" else 0,
                    use_symmetry=use_symmetry,
                    complexity=_complexity_for_kind(fitted.kind),
                )
            )

    # Joint rotational sectors over the full foreground (when applicable).
    sectors = fit_joint_sectors(
        fg,
        candidate_id="fit-sectors",
        allow_exact=allow_exact,
    )
    if sectors is not None:
        candidates.append(
            _with_selection_loss(
                sectors,
                scene=scene,
                hypothesized_holes=0,
                hypothesized_islands=0,
                hypothesized_outers=1,
                use_symmetry=use_symmetry,
                complexity=float(sectors.parameters.get("sectorCount", 1)) * 0.5,
            )
        )
        if sectors.confidence < 0.85:
            for n in (4, 5, 6, 8):
                alt = fit_joint_sectors(
                    fg,
                    candidate_id=f"fit-sectors-n{n}",
                    expected_count=n,
                    allow_exact=False,
                )
                if alt is not None:
                    candidates.append(
                        _with_selection_loss(
                            alt,
                            scene=scene,
                            hypothesized_holes=0,
                            hypothesized_islands=0,
                            hypothesized_outers=1,
                            use_symmetry=use_symmetry,
                            complexity=float(n) * 0.5,
                        )
                    )

    ranked = _rank_and_dedupe(candidates)
    diagnostics.append(f"candidates={len(ranked)}")
    report_loss = ranked[0].selectionLoss if ranked else None
    return FitReport(
        candidates=ranked,
        diagnostics=diagnostics,
        selectionLoss=report_loss,
    )


def fit_bgra(
    bgra: np.ndarray,
    *,
    has_icc_profile: bool = False,
    use_symmetry: bool = False,
    force_multi_candidate: bool = False,
) -> FitReport:
    prepared = prepare_image(bgra, has_icc_profile=has_icc_profile)
    return fit_prepared(
        prepared,
        use_symmetry=use_symmetry,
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


def _primitive_hypotheses(
    pts: np.ndarray,
    opencv_contour: np.ndarray,
    *,
    prefix: str,
    allow_exact: bool,
) -> list[FitCandidate]:
    out: list[FitCandidate] = []
    circle = fit_circle_from_points(pts, candidate_id=f"{prefix}-circle", allow_exact=allow_exact)
    if circle is not None:
        out.append(circle)
    ellipse = fit_ellipse_from_points(
        pts, candidate_id=f"{prefix}-ellipse", allow_exact=allow_exact
    )
    if ellipse is not None:
        out.append(ellipse)
    polygon = fit_polygon_from_contour(
        opencv_contour, candidate_id=f"{prefix}-polygon", allow_exact=allow_exact
    )
    if polygon is not None:
        out.append(polygon)
    arc = fit_arc_from_points(pts, candidate_id=f"{prefix}-arc", allow_exact=allow_exact)
    if arc is not None:
        out.append(arc)
    if len(pts) >= 2:
        line = fit_line_from_points(pts, candidate_id=f"{prefix}-line", allow_exact=allow_exact)
        if line is not None and line.confidence > 0.5:
            out.append(line)
    return out


def _fit_scene_composition(
    scene: SceneRecord,
    *,
    allow_exact: bool,
    use_symmetry: bool,
) -> FitCandidate | None:
    """Fit outer / hole / island contours into one composition hypothesis."""
    meaningful = [c for c in scene.contours if c.role in {"outer", "hole", "island"}]
    if not meaningful:
        return None

    chosen: list[tuple[Any, FitCandidate]] = []
    for contour in meaningful:
        if len(contour.points) < 5:
            continue
        pts = np.asarray(contour.points, dtype=np.float64)
        opencv_contour = pts.reshape(-1, 1, 2).astype(np.float32)
        hypotheses = _without_circular_ellipses(
            _primitive_hypotheses(
                pts,
                opencv_contour,
                prefix=f"part-{contour.componentId}",
                allow_exact=allow_exact,
            )
        )
        if not hypotheses:
            continue
        best = min(
            hypotheses,
            key=lambda candidate: (
                round(
                    candidate.residual / max(_scale_for_candidate(candidate), 1e-6),
                    3,
                ),
                _complexity_for_kind(candidate.kind),
            ),
        )
        chosen.append((contour, best))

    if not chosen:
        return None

    fitted_parts: list[dict[str, Any]] = []
    residuals: list[float] = []
    scales: list[float] = []
    for contour, best in chosen:
        part: dict[str, Any] = {
            "componentId": contour.componentId,
            "role": contour.role,
            "kind": best.kind,
        }
        for key, value in best.parameters.items():
            if key == "vertices" and isinstance(value, list):
                part["vertexCount"] = len(value)
                continue
            part[key] = value
        fitted_parts.append(part)
        residuals.append(best.residual)
        scales.append(max(_scale_for_candidate(best), 1e-6))

    circle_like = all(part["kind"] in {"circle", "arc"} for part in fitted_parts)
    shared_center = _share_concentric_centers(fitted_parts) if circle_like else None
    hole_count = sum(1 for p in fitted_parts if p["role"] == "hole")
    island_count = sum(1 for p in fitted_parts if p["role"] == "island")
    outer_count = sum(1 for p in fitted_parts if p["role"] == "outer")

    if circle_like:
        filled = [
            ((float(p["center"][0]), float(p["center"][1])), float(p["radius"]))
            for p in fitted_parts
            if p["role"] == "outer"
        ]
        holes = [
            ((float(p["center"][0]), float(p["center"][1])), float(p["radius"]))
            for p in fitted_parts
            if p["role"] == "hole"
        ]
        islands = [
            ((float(p["center"][0]), float(p["center"][1])), float(p["radius"]))
            for p in fitted_parts
            if p["role"] == "island"
        ]
        geometry = composition_document(
            "fit-composition",
            filled=filled,
            holes=holes,
            islands=islands,
        )
    else:
        geometry = _merge_part_geometry(
            "fit-composition",
            [best.geometry for _, best in chosen],
        )

    residual = float(np.mean(residuals)) if residuals else 1.0
    fidelity = float(np.mean([r / s for r, s in zip(residuals, scales, strict=True)]))
    free_centers = 1.0 if shared_center is not None else float(
        sum(1 for p in fitted_parts if p["kind"] in {"circle", "arc"})
    )
    complexity = free_centers + float(
        sum(_complexity_for_kind(str(p["kind"])) for p in fitted_parts)
    )
    topology = _topology_mismatch(
        scene,
        hypothesized_holes=hole_count,
        hypothesized_islands=island_count,
        hypothesized_outers=outer_count,
    )
    loss = selection_loss(
        fidelity,
        max(complexity, 1.0),
        0.0,
        float(topology),
        use_symmetry=use_symmetry,
    )
    confidence = float(max(0.0, min(1.0, 1.0 - fidelity)))
    certainty: Certainty
    if topology == 0 and fidelity <= 0.005 and allow_exact:
        certainty = "exact"
    elif topology == 0 and fidelity <= 0.02:
        certainty = "tolerance"
    elif topology == 0:
        certainty = "inferred"
    else:
        certainty = "raster"

    parameters: dict[str, Any] = {
        "primitives": fitted_parts,
        "holeCount": hole_count,
        "islandCount": island_count,
    }
    if shared_center is not None:
        parameters["sharedCenter"] = [shared_center[0], shared_center[1]]

    return FitCandidate(
        id="fit-composition",
        kind="composition",
        parameters=parameters,
        residual=round(residual, 6),
        confidence=round(confidence, 6),
        certainty=certainty,
        geometry=geometry,
        selectionLoss=round(loss, 6),
    )


def _without_circular_ellipses(hypotheses: list[FitCandidate]) -> list[FitCandidate]:
    """A near-equal-axis ellipse is the circle hypothesis, not a second shape."""
    if not any(candidate.kind == "circle" for candidate in hypotheses):
        return hypotheses
    kept: list[FitCandidate] = []
    for candidate in hypotheses:
        if candidate.kind != "ellipse":
            kept.append(candidate)
            continue
        radii = candidate.parameters.get("radii") or [0.0, 0.0]
        minor = max(min(float(radii[0]), float(radii[1])), 1e-6)
        aspect = max(float(radii[0]), float(radii[1])) / minor
        if aspect < 1.08:
            continue
        kept.append(candidate)
    return kept


def _merge_part_geometry(doc_id: str, documents: list[dict[str, Any]]) -> dict[str, Any]:
    """Concatenate per-contour geometry when the parts are not concentric circles."""
    paths: list[dict[str, Any]] = []
    points: list[tuple[float, float]] = []
    for index, document in enumerate(documents):
        for path in document.get("paths") or []:
            copied = dict(path)
            copied["id"] = f"{doc_id}:part#{index}:{path.get('id', 'path')}"
            paths.append(copied)
            for segment in path.get("segments") or []:
                point = segment.get("to") if isinstance(segment, dict) else None
                if isinstance(point, list) and len(point) >= 2:
                    points.append((float(point[0]), float(point[1])))
        bounds = document.get("bounds") or {}
        if "width" in bounds and "height" in bounds:
            x = float(bounds.get("x", 0.0))
            y = float(bounds.get("y", 0.0))
            points.append((x, y))
            points.append((x + float(bounds["width"]), y + float(bounds["height"])))
    return {
        "schemaVersion": 1,
        "id": doc_id,
        "paths": paths,
        "bounds": bounds_from_points(points),
    }


def _share_concentric_centers(parts: list[dict[str, Any]]) -> tuple[float, float] | None:
    """Collapse near-coincident centers into one shared parameter (by construction)."""
    if len(parts) < 2:
        return None
    centers = np.array([[p["center"][0], p["center"][1]] for p in parts], dtype=np.float64)
    mean = centers.mean(axis=0)
    if float(np.max(np.linalg.norm(centers - mean, axis=1))) > CONCENTRIC_CENTER_TOLERANCE:
        return None
    shared = (float(mean[0]), float(mean[1]))
    for part in parts:
        part["center"] = [shared[0], shared[1]]
    return shared


def _topology_mismatch(
    scene: SceneRecord,
    *,
    hypothesized_holes: int,
    hypothesized_islands: int,
    hypothesized_outers: int,
) -> int:
    actual_holes = sum(1 for c in scene.contours if c.role == "hole")
    actual_islands = sum(1 for c in scene.contours if c.role == "island")
    actual_outers = sum(1 for c in scene.contours if c.role == "outer")
    return (
        abs(actual_holes - hypothesized_holes)
        + abs(actual_islands - hypothesized_islands)
        + abs(actual_outers - hypothesized_outers)
    )


def _complexity_for_kind(kind: str) -> float:
    if kind == "circle":
        return 1.0
    if kind == "ellipse":
        return 2.0
    if kind == "polygon":
        return 3.0
    if kind == "arc":
        return 2.0
    if kind == "line":
        return 1.0
    if kind == "sectors":
        return 4.0
    return 2.0


def _with_selection_loss(
    candidate: FitCandidate,
    *,
    scene: SceneRecord,
    hypothesized_holes: int,
    hypothesized_islands: int,
    hypothesized_outers: int,
    use_symmetry: bool,
    complexity: float,
) -> FitCandidate:
    scale = _scale_for_candidate(candidate)
    fidelity = candidate.residual / max(scale, 1e-6)
    # A lone filled outer on a scene that has holes is a topology miss.
    topology = _topology_mismatch(
        scene,
        hypothesized_holes=hypothesized_holes,
        hypothesized_islands=hypothesized_islands,
        hypothesized_outers=hypothesized_outers,
    )
    loss = selection_loss(
        fidelity,
        complexity,
        0.0,
        float(topology),
        use_symmetry=use_symmetry,
    )
    return replace(candidate, selectionLoss=round(loss, 6))


def _scale_for_candidate(candidate: FitCandidate) -> float:
    params = candidate.parameters
    if "radius" in params:
        return float(params["radius"])
    if "radii" in params:
        radii = params["radii"]
        return float(max(radii[0], radii[1]))
    if "vertices" in params:
        return max(float(len(params["vertices"])), 1.0)
    return 1.0


def _rank_and_dedupe(candidates: list[FitCandidate]) -> list[FitCandidate]:
    seen: set[str] = set()
    unique: list[FitCandidate] = []
    for candidate in sorted(
        candidates,
        key=lambda c: (c.selectionLoss, c.residual, -c.confidence),
    ):
        key = f"{candidate.kind}:{_param_fingerprint(candidate)}"
        if key in seen:
            continue
        seen.add(key)
        unique.append(candidate)
    return unique


def _param_fingerprint(candidate: FitCandidate) -> str:
    params = candidate.parameters
    if candidate.kind == "composition":
        holes = params.get("holeCount", 0)
        islands = params.get("islandCount", 0)
        shared = params.get("sharedCenter")
        return f"h={holes}:i={islands}:shared={shared is not None}"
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
