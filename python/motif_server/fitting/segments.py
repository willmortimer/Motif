"""Segment one contour into ranked local geometric hypotheses.

Does not collapse a mixed contour to a single primitive: curvature / tangent
breaks define spans, and each span keeps every finite hypothesis ranked by
``selection_loss`` (lower first). Certainty for these fits is never ``exact``.
"""

from __future__ import annotations

import math
from typing import Any, Callable, Literal

import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.signal import find_peaks

from motif_server.contracts.models import (
    SegmentFitReport,
    SegmentSpan,
    SpanHypothesis,
)
from motif_server.fitting.models import selection_loss

SpanKindName = Literal["line", "circular-arc", "ellipse-arc", "quadratic", "cubic"]

_SPAN_KINDS: tuple[SpanKindName, ...] = (
    "line",
    "circular-arc",
    "ellipse-arc",
    "quadratic",
    "cubic",
)

_PARAM_COUNT: dict[SpanKindName, int] = {
    "line": 4,
    "circular-arc": 5,
    "ellipse-arc": 7,
    "quadratic": 6,
    "cubic": 8,
}

# Complexity prior for selection_loss (same spirit as pipeline kind weights).
# ``parameterCount`` on the hypothesis still reports geometric DOF.
_COMPLEXITY: dict[SpanKindName, float] = {
    "line": 1.0,
    "circular-arc": 2.0,
    "ellipse-arc": 2.5,
    "quadratic": 2.5,
    "cubic": 3.0,
}

_RESAMPLE_COUNT = 256
_SMOOTH_SIGMA = 0.65
_MIN_SPAN_FRAC = 0.055
_MIN_SPAN_POINTS = 10
_CURVATURE_PEAK_PROMINENCE = 0.55
_CURVATURE_PEAK_HEIGHT = 1.15
_TANGENT_BREAK_DEG = 38.0
_CURVATURE_SMOOTH_SIGMA = 1.5


def segment_contour(
    points: list[tuple[float, float]],
    *,
    contour_id: str,
) -> SegmentFitReport:
    """Split a contour into spans and rank five geometric hypotheses per span."""
    diagnostics: list[str] = []
    raw = _as_closed_polyline(points)
    if raw is None or len(raw) < 3:
        diagnostics.append("insufficient_points")
        return SegmentFitReport(
            schemaVersion=1,
            contourId=contour_id,
            spans=[],
            diagnostics=diagnostics,
        )

    resampled, cumulative = _arc_length_resample(raw, _RESAMPLE_COUNT)
    smoothed = _smooth_closed(resampled, sigma=_SMOOTH_SIGMA)
    total_len = float(cumulative[-1]) if cumulative[-1] > 0 else 1.0
    breaks = _span_boundaries(smoothed, total_len=total_len)
    diagnostics.append(f"breaks={len(breaks)}")
    diagnostics.append(f"spans={len(breaks)}")

    spans: list[SegmentSpan] = []
    n = len(smoothed)
    for index, (i0, i1) in enumerate(breaks):
        if i1 > i0:
            span_pts = smoothed[i0 : i1 + 1]
        else:
            # Closed wrap: from i0 to end, then start to i1.
            span_pts = np.vstack([smoothed[i0:], smoothed[: i1 + 1]])
        if len(span_pts) < 2:
            continue
        start_s = float(i0) / float(n)
        end_s = float(i1) / float(n)
        if i1 < i0:
            # Wrapped span: report end past 1.0 so end > start.
            end_s = 1.0 + end_s
        hypotheses = _rank_span_hypotheses(span_pts)
        if not hypotheses:
            # Guaranteed fallback so SegmentSpan.min_length=1 is satisfied.
            hypotheses = [
                SpanHypothesis(
                    schemaVersion=1,
                    kind="line",
                    parameters={
                        "x0": float(span_pts[0, 0]),
                        "y0": float(span_pts[0, 1]),
                        "x1": float(span_pts[-1, 0]),
                        "y1": float(span_pts[-1, 1]),
                    },
                    residual=0.0,
                    parameterCount=_PARAM_COUNT["line"],
                    selectionLoss=selection_loss(0.0, _COMPLEXITY["line"], 0.0, 0.0),
                    certainty="inferred",
                )
            ]
        spans.append(
            SegmentSpan(
                id=f"span-{index}",
                start=round(start_s, 6),
                end=round(end_s, 6),
                hypotheses=hypotheses,
            )
        )

    diagnostics.append(f"spanCount={len(spans)}")
    if not spans:
        diagnostics.append("no_spans")
    else:
        diagnostics.append("ranked")
        top = ",".join(span.hypotheses[0].kind for span in spans)
        diagnostics.append(f"top={top}")

    return SegmentFitReport(
        schemaVersion=1,
        contourId=contour_id,
        spans=spans,
        diagnostics=diagnostics,
    )


def _as_closed_polyline(points: list[tuple[float, float]]) -> np.ndarray | None:
    if not points:
        return None
    arr = np.asarray(points, dtype=np.float64)
    if arr.ndim != 2 or arr.shape[1] != 2 or len(arr) < 2:
        return None
    if np.linalg.norm(arr[0] - arr[-1]) > 1e-9:
        arr = np.vstack([arr, arr[0]])
    # Drop consecutive duplicates.
    keep = [0]
    for i in range(1, len(arr)):
        if np.linalg.norm(arr[i] - arr[keep[-1]]) > 1e-12:
            keep.append(i)
    cleaned = arr[keep]
    if len(cleaned) < 3:
        return None
    if np.linalg.norm(cleaned[0] - cleaned[-1]) > 1e-9:
        cleaned = np.vstack([cleaned, cleaned[0]])
    return cleaned


def _arc_length_resample(points: np.ndarray, count: int) -> tuple[np.ndarray, np.ndarray]:
    deltas = np.diff(points, axis=0)
    seg_lens = np.linalg.norm(deltas, axis=1)
    cumulative = np.concatenate([[0.0], np.cumsum(seg_lens)])
    total = float(cumulative[-1])
    if total <= 1e-12:
        flat = np.repeat(points[:1], count, axis=0)
        return flat, np.zeros(count, dtype=np.float64)
    targets = np.linspace(0.0, total, count, endpoint=False)
    xs = np.interp(targets, cumulative, points[:, 0])
    ys = np.interp(targets, cumulative, points[:, 1])
    resampled = np.column_stack([xs, ys])
    return resampled, targets


def _smooth_closed(points: np.ndarray, *, sigma: float) -> np.ndarray:
    if len(points) < 4 or sigma <= 0:
        return points.copy()
    xs = gaussian_filter1d(points[:, 0], sigma=sigma, mode="wrap")
    ys = gaussian_filter1d(points[:, 1], sigma=sigma, mode="wrap")
    return np.column_stack([xs, ys])


def _span_boundaries(points: np.ndarray, *, total_len: float) -> list[tuple[int, int]]:
    n = len(points)
    if n < _MIN_SPAN_POINTS * 2:
        return [(0, n - 1)]

    tangents = np.roll(points, -1, axis=0) - np.roll(points, 1, axis=0)
    tangent_angles = np.arctan2(tangents[:, 1], tangents[:, 0])
    d_theta = np.abs(
        (np.roll(tangent_angles, -1) - tangent_angles + math.pi) % (2 * math.pi) - math.pi
    )
    curvature = _closed_curvature(points)
    abs_k = np.abs(curvature)
    if _CURVATURE_SMOOTH_SIGMA > 0:
        abs_k = gaussian_filter1d(abs_k, sigma=_CURVATURE_SMOOTH_SIGMA, mode="wrap")
    # Robust scale: median of non-trivial curvature, not a high percentile of spikes.
    positive = abs_k[abs_k > 1e-9]
    k_scale = float(np.median(positive)) if len(positive) else 1.0
    k_norm = abs_k / max(k_scale, 1e-9)

    # Near-constant curvature (circle-like): keep a single span.
    k_std = float(np.std(k_norm))
    k_mean = float(np.mean(k_norm))
    if k_mean > 0 and k_std / max(k_mean, 1e-9) < 0.45 and float(np.max(d_theta)) < math.radians(
        _TANGENT_BREAK_DEG
    ):
        return [(0, n - 1)]

    min_distance = max(int(_MIN_SPAN_FRAC * n), _MIN_SPAN_POINTS)
    peak_idx, _ = find_peaks(
        k_norm,
        height=_CURVATURE_PEAK_HEIGHT,
        prominence=_CURVATURE_PEAK_PROMINENCE,
        distance=min_distance,
    )
    break_set: set[int] = set(int(i) for i in peak_idx)

    tangent_threshold = math.radians(_TANGENT_BREAK_DEG)
    for i, turn in enumerate(d_theta):
        if turn >= tangent_threshold:
            break_set.add(i)

    if not break_set:
        # Smooth closed shape (e.g. near-circle): one full-contour span.
        return [(0, n - 1)]

    ordered = sorted(break_set)
    # Merge breaks that are too close.
    merged: list[int] = [ordered[0]]
    for idx in ordered[1:]:
        if idx - merged[-1] < min_distance:
            # Keep the stronger curvature peak.
            if k_norm[idx] > k_norm[merged[-1]]:
                merged[-1] = idx
            continue
        merged.append(idx)
    # Wrap gap between last and first.
    wrap_gap = (merged[0] + n) - merged[-1]
    if len(merged) > 1 and wrap_gap < min_distance:
        if k_norm[merged[0]] >= k_norm[merged[-1]]:
            merged.pop()
        else:
            merged.pop(0)

    if len(merged) < 2:
        return [(0, n - 1)]

    spans: list[tuple[int, int]] = []
    for a, b in zip(merged, merged[1:] + [merged[0]]):
        start = a
        end = b
        spans.append((start, end))

    # Drop spans shorter than the minimum point count by merging forward.
    spans = _merge_short_spans(spans, n=n, min_points=_MIN_SPAN_POINTS)
    del total_len  # reserved for future absolute-length thresholds
    return spans


def _merge_short_spans(
    spans: list[tuple[int, int]],
    *,
    n: int,
    min_points: int,
) -> list[tuple[int, int]]:
    if not spans:
        return [(0, n - 1)]

    def span_len(a: int, b: int) -> int:
        return (b - a) % n or n

    current = list(spans)
    changed = True
    while changed and len(current) > 1:
        changed = False
        lengths = [span_len(a, b) for a, b in current]
        short = min(range(len(current)), key=lambda i: lengths[i])
        if lengths[short] >= min_points:
            break
        nxt = (short + 1) % len(current)
        a0, _ = current[short]
        _, b1 = current[nxt]
        current[short] = (a0, b1)
        del current[nxt]
        changed = True
    return current or [(0, n - 1)]


def _closed_curvature(points: np.ndarray) -> np.ndarray:
    x = points[:, 0]
    y = points[:, 1]
    dx = 0.5 * (np.roll(x, -1) - np.roll(x, 1))
    dy = 0.5 * (np.roll(y, -1) - np.roll(y, 1))
    ddx = 0.5 * (np.roll(dx, -1) - np.roll(dx, 1))
    ddy = 0.5 * (np.roll(dy, -1) - np.roll(dy, 1))
    numer = dx * ddy - dy * ddx
    denom = (dx * dx + dy * dy) ** 1.5
    with np.errstate(divide="ignore", invalid="ignore"):
        kappa = np.where(denom > 1e-12, numer / denom, 0.0)
    return kappa.astype(np.float64)


def _rank_span_hypotheses(points: np.ndarray) -> list[SpanHypothesis]:
    scale = _span_scale(points)
    hypotheses: list[SpanHypothesis] = []
    fitters: dict[SpanKindName, Callable[[np.ndarray], tuple[dict[str, Any], float] | None]] = {
        "line": _fit_line,
        "circular-arc": _fit_circular_arc,
        "ellipse-arc": _fit_ellipse_arc,
        "quadratic": _fit_quadratic,
        "cubic": _fit_cubic,
    }
    for kind in _SPAN_KINDS:
        fitted = fitters[kind](points)
        if fitted is None:
            continue
        params, residual = fitted
        if not math.isfinite(residual):
            continue
        # Within-span ranking: absolute residual fidelity + kind complexity prior.
        fidelity = float(residual)
        complexity = float(_COMPLEXITY[kind])
        loss = selection_loss(fidelity, complexity, 0.0, 0.0)
        if not math.isfinite(loss):
            continue
        certainty_fidelity = float(residual) / max(scale, 1e-6)
        hypotheses.append(
            SpanHypothesis(
                schemaVersion=1,
                kind=kind,
                parameters=params,
                residual=round(float(residual), 6),
                parameterCount=_PARAM_COUNT[kind],
                selectionLoss=round(float(loss), 6),
                certainty=_certainty_for_fit(certainty_fidelity),
            )
        )
    hypotheses.sort(key=lambda h: (h.selectionLoss, h.residual, h.parameterCount))
    return hypotheses


def _span_scale(points: np.ndarray) -> float:
    chord = float(np.linalg.norm(points[-1] - points[0]))
    if len(points) >= 2:
        arc = float(np.sum(np.linalg.norm(np.diff(points, axis=0), axis=1)))
    else:
        arc = chord
    bbox = points.max(axis=0) - points.min(axis=0)
    diag = float(np.linalg.norm(bbox))
    return max(chord, arc * 0.25, diag * 0.25, 1.0)


def _certainty_for_fit(fidelity: float) -> Literal["tolerance", "inferred", "raster"]:
    if fidelity <= 0.02:
        return "tolerance"
    if fidelity <= 0.08:
        return "inferred"
    return "raster"


def _fit_line(points: np.ndarray) -> tuple[dict[str, Any], float] | None:
    if len(points) < 2:
        return None
    # Total least-squares line via SVD.
    centroid = points.mean(axis=0)
    centered = points - centroid
    _u, _s, vt = np.linalg.svd(centered, full_matrices=False)
    direction = vt[0]
    norm = float(np.linalg.norm(direction))
    if norm <= 1e-12:
        return None
    direction = direction / norm
    projections = centered @ direction
    start = centroid + direction * float(projections.min())
    end = centroid + direction * float(projections.max())
    ortho = centered[:, 0] * direction[1] - centered[:, 1] * direction[0]
    residual = float(np.sqrt(np.mean(ortho**2)))
    params = {
        "x0": float(start[0]),
        "y0": float(start[1]),
        "x1": float(end[0]),
        "y1": float(end[1]),
    }
    return params, residual


def _fit_circular_arc(points: np.ndarray) -> tuple[dict[str, Any], float] | None:
    if len(points) < 3:
        return None
    center, radius = _fit_circle_algebraic(points)
    if center is None or radius is None or radius <= 1e-9:
        return None
    distances = np.linalg.norm(points - center, axis=1)
    residual = float(np.sqrt(np.mean((distances - radius) ** 2)))
    angles = np.arctan2(points[:, 1] - center[1], points[:, 0] - center[0])
    start_deg, end_deg = _angular_span_degrees(angles)
    params = {
        "center": [float(center[0]), float(center[1])],
        "radius": float(radius),
        "startAngle": start_deg,
        "endAngle": end_deg,
    }
    return params, residual


def _fit_ellipse_arc(points: np.ndarray) -> tuple[dict[str, Any], float] | None:
    if len(points) < 5:
        return None
    try:
        import cv2
    except ImportError:
        return _fit_ellipse_arc_numpy(points)
    try:
        (cx, cy), (width, height), angle = cv2.fitEllipse(points.astype(np.float32))
    except Exception:
        return _fit_ellipse_arc_numpy(points)
    rx, ry = float(width) / 2.0, float(height) / 2.0
    if rx <= 1e-9 or ry <= 1e-9:
        return None
    residual = _ellipse_residual(points, cx, cy, rx, ry, angle)
    local_angles = _ellipse_parametric_angles(points, cx, cy, rx, ry, angle)
    start_deg, end_deg = _angular_span_degrees(local_angles)
    params = {
        "center": [float(cx), float(cy)],
        "radii": [rx, ry],
        "rotation": float(angle),
        "startAngle": start_deg,
        "endAngle": end_deg,
    }
    return params, residual


def _fit_ellipse_arc_numpy(points: np.ndarray) -> tuple[dict[str, Any], float] | None:
    # Fallback: axis-aligned covariance ellipse when OpenCV is unavailable.
    if len(points) < 5:
        return None
    centroid = points.mean(axis=0)
    centered = points - centroid
    cov = np.cov(centered.T)
    eigvals, eigvecs = np.linalg.eigh(cov)
    order = np.argsort(eigvals)[::-1]
    eigvals = eigvals[order]
    eigvecs = eigvecs[:, order]
    rx = math.sqrt(max(float(eigvals[0]), 0.0)) * 2.0
    ry = math.sqrt(max(float(eigvals[1]), 0.0)) * 2.0
    if rx <= 1e-9 or ry <= 1e-9:
        return None
    angle = math.degrees(math.atan2(eigvecs[1, 0], eigvecs[0, 0]))
    residual = _ellipse_residual(points, centroid[0], centroid[1], rx, ry, angle)
    local_angles = _ellipse_parametric_angles(
        points, centroid[0], centroid[1], rx, ry, angle
    )
    start_deg, end_deg = _angular_span_degrees(local_angles)
    params = {
        "center": [float(centroid[0]), float(centroid[1])],
        "radii": [float(rx), float(ry)],
        "rotation": float(angle),
        "startAngle": start_deg,
        "endAngle": end_deg,
    }
    return params, residual


def _ellipse_residual(
    points: np.ndarray,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    angle_deg: float,
) -> float:
    theta = math.radians(float(angle_deg))
    cos_t, sin_t = math.cos(theta), math.sin(theta)
    local = points - np.array([cx, cy], dtype=np.float64)
    x = local[:, 0] * cos_t + local[:, 1] * sin_t
    y = -local[:, 0] * sin_t + local[:, 1] * cos_t
    algebraic = (x / rx) ** 2 + (y / ry) ** 2 - 1.0
    return float(np.sqrt(np.mean(algebraic**2)) * max(rx, ry))


def _ellipse_parametric_angles(
    points: np.ndarray,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    angle_deg: float,
) -> np.ndarray:
    theta = math.radians(float(angle_deg))
    cos_t, sin_t = math.cos(theta), math.sin(theta)
    local = points - np.array([cx, cy], dtype=np.float64)
    x = local[:, 0] * cos_t + local[:, 1] * sin_t
    y = -local[:, 0] * sin_t + local[:, 1] * cos_t
    return np.arctan2(y / max(ry, 1e-9), x / max(rx, 1e-9))


def _fit_quadratic(points: np.ndarray) -> tuple[dict[str, Any], float] | None:
    if len(points) < 3:
        return None
    best: tuple[dict[str, Any], float] | None = None
    for ts in _parameterizations(points):
        candidate = _fit_quadratic_with_t(points, ts)
        if candidate is None:
            continue
        if best is None or candidate[1] < best[1]:
            best = candidate
    return best


def _fit_quadratic_with_t(
    points: np.ndarray, ts: np.ndarray
) -> tuple[dict[str, Any], float] | None:
    p0 = points[0]
    p2 = points[-1]
    # B(t) = (1-t)^2 P0 + 2(1-t)t C + t^2 P2
    weights = 2.0 * (1.0 - ts) * ts
    target = points - np.outer((1.0 - ts) ** 2, p0) - np.outer(ts**2, p2)
    mask = np.abs(weights) > 1e-9
    if int(np.count_nonzero(mask)) < 1:
        control = 0.5 * (p0 + p2)
    else:
        w = weights[mask]
        a = float(np.sum(w * w))
        bx = float(np.sum(w * target[mask, 0]))
        by = float(np.sum(w * target[mask, 1]))
        if a <= 1e-12:
            control = 0.5 * (p0 + p2)
        else:
            control = np.array([bx / a, by / a], dtype=np.float64)
    fitted = (
        np.outer((1.0 - ts) ** 2, p0)
        + np.outer(2.0 * (1.0 - ts) * ts, control)
        + np.outer(ts**2, p2)
    )
    residual = float(np.sqrt(np.mean(np.sum((points - fitted) ** 2, axis=1))))
    params = {
        "x0": float(p0[0]),
        "y0": float(p0[1]),
        "cx": float(control[0]),
        "cy": float(control[1]),
        "x1": float(p2[0]),
        "y1": float(p2[1]),
    }
    return params, residual


def _fit_cubic(points: np.ndarray) -> tuple[dict[str, Any], float] | None:
    if len(points) < 4:
        return None
    best: tuple[dict[str, Any], float] | None = None
    for ts in _parameterizations(points):
        candidate = _fit_cubic_with_t(points, ts)
        if candidate is None:
            continue
        if best is None or candidate[1] < best[1]:
            best = candidate
    return best


def _fit_cubic_with_t(
    points: np.ndarray, ts: np.ndarray
) -> tuple[dict[str, Any], float] | None:
    p0 = points[0]
    p3 = points[-1]
    # B = (1-t)^3 P0 + 3(1-t)^2 t C1 + 3(1-t) t^2 C2 + t^3 P3
    b0 = (1.0 - ts) ** 3
    b1 = 3.0 * (1.0 - ts) ** 2 * ts
    b2 = 3.0 * (1.0 - ts) * ts**2
    b3 = ts**3
    target = points - np.outer(b0, p0) - np.outer(b3, p3)
    a11 = float(np.dot(b1, b1))
    a12 = float(np.dot(b1, b2))
    a22 = float(np.dot(b2, b2))
    det = a11 * a22 - a12 * a12
    if abs(det) <= 1e-14:
        c1 = p0 + (p3 - p0) / 3.0
        c2 = p0 + 2.0 * (p3 - p0) / 3.0
    else:
        c1 = np.zeros(2, dtype=np.float64)
        c2 = np.zeros(2, dtype=np.float64)
        for axis in (0, 1):
            rhs1 = float(np.dot(b1, target[:, axis]))
            rhs2 = float(np.dot(b2, target[:, axis]))
            c1[axis] = (a22 * rhs1 - a12 * rhs2) / det
            c2[axis] = (a11 * rhs2 - a12 * rhs1) / det
    fitted = (
        np.outer(b0, p0)
        + np.outer(b1, c1)
        + np.outer(b2, c2)
        + np.outer(b3, p3)
    )
    residual = float(np.sqrt(np.mean(np.sum((points - fitted) ** 2, axis=1))))
    params = {
        "x0": float(p0[0]),
        "y0": float(p0[1]),
        "c1x": float(c1[0]),
        "c1y": float(c1[1]),
        "c2x": float(c2[0]),
        "c2y": float(c2[1]),
        "x1": float(p3[0]),
        "y1": float(p3[1]),
    }
    return params, residual


def _chord_parameters(points: np.ndarray) -> np.ndarray:
    if len(points) == 1:
        return np.array([0.0], dtype=np.float64)
    seg = np.linalg.norm(np.diff(points, axis=0), axis=1)
    cumulative = np.concatenate([[0.0], np.cumsum(seg)])
    total = float(cumulative[-1])
    if total <= 1e-12:
        return np.linspace(0.0, 1.0, len(points))
    return cumulative / total


def _parameterizations(points: np.ndarray) -> list[np.ndarray]:
    chord = _chord_parameters(points)
    uniform = np.linspace(0.0, 1.0, len(points))
    # Centripetal (sqrt chord) often stabilizes sharp bends.
    if len(points) == 1:
        centripetal = chord
    else:
        seg = np.sqrt(np.linalg.norm(np.diff(points, axis=0), axis=1))
        cumulative = np.concatenate([[0.0], np.cumsum(seg)])
        total = float(cumulative[-1])
        centripetal = (
            cumulative / total if total > 1e-12 else uniform.copy()
        )
    return [chord, uniform, centripetal]


def _fit_circle_algebraic(
    points: np.ndarray,
) -> tuple[np.ndarray | None, float | None]:
    """Algebraic least-squares circle (Kåsa)."""
    x = points[:, 0]
    y = points[:, 1]
    a = np.column_stack([2 * x, 2 * y, np.ones(len(points))])
    b = x**2 + y**2
    try:
        sol, *_ = np.linalg.lstsq(a, b, rcond=None)
    except np.linalg.LinAlgError:
        return None, None
    cx, cy, c = (float(sol[0]), float(sol[1]), float(sol[2]))
    radius_sq = cx * cx + cy * cy + c
    if radius_sq <= 1e-12:
        return None, None
    return np.array([cx, cy], dtype=np.float64), float(math.sqrt(radius_sq))


def _angular_span_degrees(angles: np.ndarray) -> tuple[float, float]:
    if len(angles) == 0:
        return 0.0, 0.0
    mean = float(np.arctan2(np.mean(np.sin(angles)), np.mean(np.cos(angles))))
    shifted = (angles - mean + math.pi) % (2 * math.pi) - math.pi
    start = mean + float(shifted.min())
    end = mean + float(shifted.max())
    return float(math.degrees(start)), float(math.degrees(end))
