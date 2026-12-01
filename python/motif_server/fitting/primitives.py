"""Primitive fitting: lines, circles, ellipses, arcs, and polygons."""

from __future__ import annotations

import math
from typing import Any

import cv2
import numpy as np

from motif_server.fitting.geometry_emit import (
    circle_document,
    ellipse_document,
    line_document,
    polygon_document,
)
from motif_server.fitting.models import (
    CIRCLE_RADIUS_TOLERANCE,
    Certainty,
    FitCandidate,
)


def _confidence_from_residual(residual: float, *, scale: float = 1.0) -> float:
    if scale <= 0:
        return 0.0
    normalized = residual / scale
    return float(max(0.0, min(1.0, 1.0 - normalized)))


def _certainty_for_residual(
    residual: float,
    *,
    scale: float,
    allow_exact: bool,
) -> Certainty:
    if scale <= 0:
        return "unavailable"
    ratio = residual / scale
    if allow_exact and ratio <= 0.005:
        return "exact"
    if ratio <= CIRCLE_RADIUS_TOLERANCE:
        return "tolerance"
    if ratio <= 0.08:
        return "inferred"
    return "raster"


def fit_circle_from_points(
    points: np.ndarray,
    *,
    candidate_id: str = "circle",
    allow_exact: bool = True,
) -> FitCandidate | None:
    """Least-squares / min-enclosing circle fit on Nx2 points."""
    pts = _as_points(points)
    if pts is None or len(pts) < 5:
        return None
    (cx, cy), radius = cv2.minEnclosingCircle(pts.astype(np.float32))
    if radius <= 1e-6:
        return None
    center = (float(cx), float(cy))
    r = float(radius)
    distances = np.linalg.norm(pts - np.array(center, dtype=np.float64), axis=1)
    residual = float(np.sqrt(np.mean((distances - r) ** 2)))
    certainty = _certainty_for_residual(residual, scale=r, allow_exact=allow_exact)
    confidence = _confidence_from_residual(residual, scale=r)
    geometry = circle_document(candidate_id, center=center, radius=r)
    return FitCandidate(
        id=candidate_id,
        kind="circle",
        parameters={"center": [center[0], center[1]], "radius": r},
        residual=round(residual, 6),
        confidence=round(confidence, 6),
        certainty=certainty,
        geometry=geometry,
    )


def fit_ellipse_from_points(
    points: np.ndarray,
    *,
    candidate_id: str = "ellipse",
    allow_exact: bool = True,
) -> FitCandidate | None:
    pts = _as_points(points)
    if pts is None or len(pts) < 5:
        return None
    try:
        ellipse = cv2.fitEllipse(pts.astype(np.float32))
    except cv2.error:
        return None
    (cx, cy), (width, height), angle = ellipse
    rx, ry = float(width) / 2.0, float(height) / 2.0
    if rx <= 1e-6 or ry <= 1e-6:
        return None
    # Residual: mean radial error against the ellipse in local coordinates.
    theta = math.radians(float(angle))
    cos_t, sin_t = math.cos(theta), math.sin(theta)
    local = pts - np.array([cx, cy], dtype=np.float64)
    x = local[:, 0] * cos_t + local[:, 1] * sin_t
    y = -local[:, 0] * sin_t + local[:, 1] * cos_t
    # Algebraic residual of (x/rx)^2 + (y/ry)^2 - 1, converted to px-ish scale.
    algebraic = (x / rx) ** 2 + (y / ry) ** 2 - 1.0
    residual = float(np.sqrt(np.mean(algebraic**2)) * max(rx, ry))
    scale = max(rx, ry)
    certainty = _certainty_for_residual(residual, scale=scale, allow_exact=allow_exact)
    confidence = _confidence_from_residual(residual, scale=scale)
    geometry = ellipse_document(
        candidate_id,
        center=(float(cx), float(cy)),
        radii=(rx, ry),
        rotation_deg=float(angle),
    )
    return FitCandidate(
        id=candidate_id,
        kind="ellipse",
        parameters={
            "center": [float(cx), float(cy)],
            "radii": [rx, ry],
            "rotation": float(angle),
        },
        residual=round(residual, 6),
        confidence=round(confidence, 6),
        certainty=certainty,
        geometry=geometry,
    )


def fit_line_from_points(
    points: np.ndarray,
    *,
    candidate_id: str = "line",
    allow_exact: bool = True,
) -> FitCandidate | None:
    pts = _as_points(points)
    if pts is None or len(pts) < 2:
        return None
    fitted = cv2.fitLine(pts.astype(np.float32), cv2.DIST_L2, 0, 0.01, 0.01)
    vx, vy, x0, y0 = (float(np.asarray(v).reshape(-1)[0]) for v in fitted)
    direction = np.array([vx, vy], dtype=np.float64)
    origin = np.array([x0, y0], dtype=np.float64)
    norm = np.linalg.norm(direction)
    if norm <= 1e-9:
        return None
    direction = direction / norm
    projections = (pts - origin) @ direction
    start = origin + direction * float(projections.min())
    end = origin + direction * float(projections.max())
    # Perpendicular distances.
    ortho = pts - origin
    cross = ortho[:, 0] * direction[1] - ortho[:, 1] * direction[0]
    residual = float(np.sqrt(np.mean(cross**2)))
    length = float(np.linalg.norm(end - start)) or 1.0
    certainty = _certainty_for_residual(residual, scale=length, allow_exact=allow_exact)
    confidence = _confidence_from_residual(residual, scale=max(length * 0.05, 1.0))
    geometry = line_document(
        candidate_id,
        start=(float(start[0]), float(start[1])),
        end=(float(end[0]), float(end[1])),
    )
    return FitCandidate(
        id=candidate_id,
        kind="line",
        parameters={
            "start": [float(start[0]), float(start[1])],
            "end": [float(end[0]), float(end[1])],
        },
        residual=round(residual, 6),
        confidence=round(confidence, 6),
        certainty=certainty,
        geometry=geometry,
    )


def fit_polygon_from_contour(
    contour: np.ndarray,
    *,
    candidate_id: str = "polygon",
    epsilon_ratio: float = 0.02,
    allow_exact: bool = True,
) -> FitCandidate | None:
    if contour is None or len(contour) < 3:
        return None
    peri = float(cv2.arcLength(contour, True))
    if peri <= 1e-6:
        return None
    approx = cv2.approxPolyDP(contour, epsilon_ratio * peri, True)
    if approx is None or len(approx) < 3:
        return None
    vertices = [(float(p[0][0]), float(p[0][1])) for p in approx]
    # Residual: mean distance from original contour points to the polygon edges.
    pts = contour.reshape(-1, 2).astype(np.float64)
    residual = _mean_point_to_polyline_distance(pts, vertices, closed=True)
    scale = peri / max(len(vertices), 1)
    certainty = _certainty_for_residual(residual, scale=max(scale, 1.0), allow_exact=allow_exact)
    confidence = _confidence_from_residual(residual, scale=max(scale, 1.0))
    geometry = polygon_document(candidate_id, vertices=vertices)
    return FitCandidate(
        id=candidate_id,
        kind="polygon",
        parameters={
            "vertexCount": len(vertices),
            "vertices": [[x, y] for x, y in vertices],
        },
        residual=round(residual, 6),
        confidence=round(confidence, 6),
        certainty=certainty,
        geometry=geometry,
    )


def fit_arc_from_points(
    points: np.ndarray,
    *,
    candidate_id: str = "arc",
    allow_exact: bool = True,
) -> FitCandidate | None:
    """Fit a circular arc (open) via min-enclosing circle + angular span."""
    circle = fit_circle_from_points(
        points,
        candidate_id=candidate_id,
        allow_exact=allow_exact,
    )
    if circle is None:
        return None
    pts = _as_points(points)
    if pts is None:
        return None
    cx, cy = circle.parameters["center"]
    angles = np.arctan2(pts[:, 1] - cy, pts[:, 0] - cx)
    # Unwrap around the circular mean.
    mean = float(np.arctan2(np.mean(np.sin(angles)), np.mean(np.cos(angles))))
    shifted = (angles - mean + math.pi) % (2 * math.pi) - math.pi
    start = mean + float(shifted.min())
    end = mean + float(shifted.max())
    params: dict[str, Any] = {
        "center": [cx, cy],
        "radius": circle.parameters["radius"],
        "startAngle": math.degrees(start),
        "endAngle": math.degrees(end),
    }
    return FitCandidate(
        id=candidate_id,
        kind="arc",
        parameters=params,
        residual=circle.residual,
        confidence=circle.confidence,
        certainty=circle.certainty if circle.certainty != "exact" else (
            "exact" if allow_exact else "tolerance"
        ),
        geometry=circle.geometry,
    )


def _as_points(points: np.ndarray) -> np.ndarray | None:
    if points is None:
        return None
    arr = np.asarray(points)
    if arr.ndim == 3 and arr.shape[1] == 1:
        arr = arr.reshape(-1, 2)
    elif arr.ndim == 2 and arr.shape[1] == 2:
        pass
    else:
        return None
    if len(arr) == 0:
        return None
    return arr.astype(np.float64)


def _mean_point_to_polyline_distance(
    points: np.ndarray,
    vertices: list[tuple[float, float]],
    *,
    closed: bool,
) -> float:
    if len(vertices) < 2:
        return float("inf")
    edges: list[tuple[np.ndarray, np.ndarray]] = []
    for i in range(len(vertices) - 1):
        edges.append(
            (
                np.array(vertices[i], dtype=np.float64),
                np.array(vertices[i + 1], dtype=np.float64),
            )
        )
    if closed:
        edges.append(
            (
                np.array(vertices[-1], dtype=np.float64),
                np.array(vertices[0], dtype=np.float64),
            )
        )
    distances = []
    for point in points:
        best = min(_point_segment_distance(point, a, b) for a, b in edges)
        distances.append(best)
    return float(np.mean(distances)) if distances else float("inf")


def _point_segment_distance(point: np.ndarray, a: np.ndarray, b: np.ndarray) -> float:
    ab = b - a
    denom = float(np.dot(ab, ab))
    if denom <= 1e-12:
        return float(np.linalg.norm(point - a))
    t = float(np.clip(np.dot(point - a, ab) / denom, 0.0, 1.0))
    proj = a + t * ab
    return float(np.linalg.norm(point - proj))
