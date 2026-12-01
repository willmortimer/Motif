"""Joint refinement of shared geometric parameters across circle hypotheses."""

from __future__ import annotations

from typing import Any

import numpy as np
from scipy.optimize import least_squares

from motif_server.fitting.models import CONCENTRIC_CENTER_TOLERANCE


def joint_refine_circles(circles: list[dict]) -> list[dict]:
    """Refine circle parameters, sharing one center when concentric.

    Each input dict should provide an initial ``center`` ``[x, y]`` (or ``cx`` /
    ``cy``), a ``radius``, and sample ``points`` (or ``samples``) as ``[[x, y],
    ...]``. When all initial centers lie within
    ``CONCENTRIC_CENTER_TOLERANCE`` of their mean, SciPy ``least_squares``
    refits one shared center and independent radii. Otherwise each circle is
    refined independently.
    """
    if not circles:
        return []

    parsed: list[tuple[dict[str, Any], np.ndarray, np.ndarray, float]] = []
    for circle in circles:
        center, radius, points = _extract_circle(circle)
        parsed.append((dict(circle), center, points, radius))

    centers = np.array([item[1] for item in parsed], dtype=np.float64)
    mean = centers.mean(axis=0)
    spread = float(np.max(np.linalg.norm(centers - mean, axis=1)))
    share_center = len(parsed) >= 2 and spread <= CONCENTRIC_CENTER_TOLERANCE

    if share_center:
        return _refine_shared_center(parsed, mean)
    return [_refine_independent(circle, center, points, radius) for circle, center, points, radius in parsed]


def _extract_circle(
    circle: dict[str, Any],
) -> tuple[np.ndarray, float, np.ndarray]:
    center = _as_center(circle)
    radius = _as_radius(circle, center)
    points = _as_points(circle)
    if points is None or len(points) < 3:
        raise ValueError("each circle requires at least three sample points")
    if not np.isfinite(center).all() or not np.isfinite(radius) or radius <= 0:
        # Bootstrap from samples when the caller omitted a usable seed.
        center, radius = _algebraic_circle(points)
    return center, float(radius), points


def _as_center(circle: dict[str, Any]) -> np.ndarray:
    raw = circle.get("center")
    if isinstance(raw, (list, tuple)) and len(raw) >= 2:
        return np.array([float(raw[0]), float(raw[1])], dtype=np.float64)
    if "cx" in circle and "cy" in circle:
        return np.array([float(circle["cx"]), float(circle["cy"])], dtype=np.float64)
    return np.array([np.nan, np.nan], dtype=np.float64)


def _as_radius(circle: dict[str, Any], center: np.ndarray) -> float:
    if "radius" in circle and circle["radius"] is not None:
        return float(circle["radius"])
    points = _as_points(circle)
    if points is None or not np.isfinite(center).all():
        return float("nan")
    return float(np.mean(np.linalg.norm(points - center, axis=1)))


def _as_points(circle: dict[str, Any]) -> np.ndarray | None:
    raw = circle.get("points")
    if raw is None:
        raw = circle.get("samples")
    if raw is None:
        return None
    arr = np.asarray(raw, dtype=np.float64)
    if arr.ndim != 2 or arr.shape[1] != 2 or len(arr) == 0:
        return None
    return arr


def _algebraic_circle(points: np.ndarray) -> tuple[np.ndarray, float]:
    x = points[:, 0]
    y = points[:, 1]
    a = np.column_stack([2 * x, 2 * y, np.ones(len(points))])
    b = x * x + y * y
    sol, *_ = np.linalg.lstsq(a, b, rcond=None)
    cx, cy, c = (float(sol[0]), float(sol[1]), float(sol[2]))
    radius_sq = cx * cx + cy * cy + c
    if radius_sq <= 1e-12:
        center = points.mean(axis=0)
        radius = float(np.mean(np.linalg.norm(points - center, axis=1)))
        return center.astype(np.float64), max(radius, 1e-6)
    return np.array([cx, cy], dtype=np.float64), float(np.sqrt(radius_sq))


def _refine_shared_center(
    parsed: list[tuple[dict[str, Any], np.ndarray, np.ndarray, float]],
    mean: np.ndarray,
) -> list[dict[str, Any]]:
    radii0 = np.array([max(item[3], 1e-6) for item in parsed], dtype=np.float64)
    x0 = np.concatenate([mean.astype(np.float64), radii0])

    def residual(params: np.ndarray) -> np.ndarray:
        cx, cy = float(params[0]), float(params[1])
        center = np.array([cx, cy], dtype=np.float64)
        chunks: list[np.ndarray] = []
        for index, (_, _, points, _) in enumerate(parsed):
            radius = float(params[2 + index])
            chunks.append(np.linalg.norm(points - center, axis=1) - radius)
        return np.concatenate(chunks)

    result = least_squares(residual, x0, method="lm")
    shared = [float(result.x[0]), float(result.x[1])]
    out: list[dict[str, Any]] = []
    for index, (circle, _, _, _) in enumerate(parsed):
        updated = dict(circle)
        updated["center"] = [shared[0], shared[1]]
        updated["radius"] = float(abs(result.x[2 + index]))
        if "cx" in updated:
            updated["cx"] = shared[0]
        if "cy" in updated:
            updated["cy"] = shared[1]
        out.append(updated)
    return out


def _refine_independent(
    circle: dict[str, Any],
    center: np.ndarray,
    points: np.ndarray,
    radius: float,
) -> dict[str, Any]:
    x0 = np.array([center[0], center[1], max(radius, 1e-6)], dtype=np.float64)

    def residual(params: np.ndarray) -> np.ndarray:
        c = np.array([params[0], params[1]], dtype=np.float64)
        return np.linalg.norm(points - c, axis=1) - float(params[2])

    result = least_squares(residual, x0, method="lm")
    updated = dict(circle)
    cx, cy = float(result.x[0]), float(result.x[1])
    updated["center"] = [cx, cy]
    updated["radius"] = float(abs(result.x[2]))
    if "cx" in updated:
        updated["cx"] = cx
    if "cy" in updated:
        updated["cy"] = cy
    return updated
