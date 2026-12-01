"""Joint fitting for repeated radial sectors.

N copies of one wedge around a center share one radius and one sector angle.
"""

from __future__ import annotations

import math
from typing import Any

import cv2
import numpy as np

from motif_server.fitting.geometry_emit import sector_document
from motif_server.fitting.models import (
    CIRCLE_RADIUS_TOLERANCE,
    Certainty,
    FitCandidate,
)


def fit_joint_sectors(
    foreground: np.ndarray,
    *,
    candidate_id: str = "sectors",
    expected_count: int | None = None,
    allow_exact: bool = True,
) -> FitCandidate | None:
    """Fit N identical wedges sharing center, radius, and angular width."""
    mask = foreground.astype(np.uint8)
    if mask.ndim != 2 or not np.any(mask):
        return None

    ys, xs = np.where(mask > 0)
    if len(xs) < 20:
        return None
    # Mass center as the shared rotation center.
    cx = float(np.mean(xs))
    cy = float(np.mean(ys))
    center = (cx, cy)

    # Contours of disconnected wedges (or a single ring broken into sectors).
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    wedges: list[dict[str, float]] = []
    for contour in contours:
        area = float(cv2.contourArea(contour))
        if area < 25:
            continue
        pts = contour.reshape(-1, 2).astype(np.float64)
        angles = np.arctan2(pts[:, 1] - cy, pts[:, 0] - cx)
        radii = np.linalg.norm(pts - np.array(center), axis=1)
        mean_angle = float(np.arctan2(np.mean(np.sin(angles)), np.mean(np.cos(angles))))
        shifted = (angles - mean_angle + math.pi) % (2 * math.pi) - math.pi
        span = float(shifted.max() - shifted.min())
        outer = float(np.percentile(radii, 95))
        inner = float(np.percentile(radii, 5))
        wedges.append(
            {
                "angle": mean_angle,
                "span": abs(span),
                "outer": outer,
                "inner": inner,
                "area": area,
            }
        )

    if not wedges:
        return _fit_from_polar_histogram(
            xs,
            ys,
            center,
            candidate_id=candidate_id,
            expected_count=expected_count,
            allow_exact=allow_exact,
        )

    # Prefer polar histogram when contours are a single connected ring.
    if len(wedges) == 1 and expected_count and expected_count > 1:
        return _fit_from_polar_histogram(
            xs,
            ys,
            center,
            candidate_id=candidate_id,
            expected_count=expected_count,
            allow_exact=allow_exact,
        )

    if len(wedges) == 1:
        # Fall back to angular occupancy peaks for multi-sector rings drawn as one blob.
        hist = _fit_from_polar_histogram(
            xs,
            ys,
            center,
            candidate_id=candidate_id,
            expected_count=expected_count,
            allow_exact=allow_exact,
        )
        if hist is not None:
            return hist

    wedges.sort(key=lambda w: w["angle"])
    count = len(wedges)
    # Joint sector fitting requires repeated copies (N ≥ 2).
    if count < 2 and expected_count is None:
        return None
    if expected_count is not None and expected_count >= 2 and count != expected_count:
        # Prefer histogram when disconnected-wedge count disagrees with the probe.
        hist = _fit_from_polar_histogram(
            xs,
            ys,
            center,
            candidate_id=candidate_id,
            expected_count=expected_count,
            allow_exact=allow_exact,
        )
        if hist is not None:
            return hist
    if count < 2:
        return None

    shared_radius = float(np.mean([w["outer"] for w in wedges]))
    shared_angle = float(np.degrees(np.mean([w["span"] for w in wedges])))
    start_angle = float(np.degrees(wedges[0]["angle"] - wedges[0]["span"] / 2.0))

    residual = _sector_residual(xs, ys, center, shared_radius, count, shared_angle, start_angle)
    certainty = _sector_certainty(residual, shared_radius, allow_exact=allow_exact and count > 1)
    confidence = max(0.0, min(1.0, 1.0 - residual / max(shared_radius, 1.0)))

    geometry = sector_document(
        candidate_id,
        center=center,
        radius=shared_radius,
        sector_count=count,
        sector_angle_deg=shared_angle,
        start_angle_deg=start_angle,
    )
    parameters: dict[str, Any] = {
        "center": [cx, cy],
        "radius": shared_radius,
        "sectorCount": count,
        "sectorAngle": shared_angle,
        "startAngle": start_angle,
        "shared": True,
    }
    return FitCandidate(
        id=candidate_id,
        kind="sectors",
        parameters=parameters,
        residual=round(residual, 6),
        confidence=round(confidence, 6),
        certainty=certainty,
        geometry=geometry,
    )


def _fit_from_polar_histogram(
    xs: np.ndarray,
    ys: np.ndarray,
    center: tuple[float, float],
    *,
    candidate_id: str,
    expected_count: int | None,
    allow_exact: bool,
) -> FitCandidate | None:
    cx, cy = center
    angles = np.arctan2(ys.astype(np.float64) - cy, xs.astype(np.float64) - cx)
    radii = np.hypot(xs.astype(np.float64) - cx, ys.astype(np.float64) - cy)
    shared_radius = float(np.percentile(radii, 95))
    if shared_radius <= 1e-6:
        return None

    bins = 360
    hist, edges = np.histogram(angles, bins=bins, range=(-math.pi, math.pi))
    # Smooth slightly to stabilize peaks.
    kernel = np.ones(5, dtype=np.float64) / 5.0
    smooth = np.convolve(hist.astype(np.float64), kernel, mode="same")
    threshold = max(float(np.max(smooth)) * 0.35, 1.0)
    occupied = smooth >= threshold

    # Count rising edges as sectors.
    rolled = np.roll(occupied, 1)
    starts = np.where(occupied & ~rolled)[0]
    count = int(len(starts))
    if expected_count is not None and expected_count >= 2:
        # Also score the expected periodicity via autocorrelation.
        count = int(expected_count)

    occupancy = float(np.mean(occupied))
    # A near-full annulus/disk (no angular gaps) is not a sector mark.
    if occupancy > 0.92 and expected_count is None:
        return None

    if count < 2:
        # Try common rotational marks 3..12 via angular autocorrelation.
        best_n, best_score = _best_sector_count(smooth)
        if best_n >= 2 and best_score > 0.15:
            count = best_n
        else:
            return None

    # Duty cycle ≈ fraction of occupied bins / count.
    sector_angle = max(1.0, min(360.0 / count, occupancy * 360.0 / count * 1.15))
    # Align start to the first rising edge.
    if len(starts) > 0:
        start_angle = float(math.degrees(edges[int(starts[0])]))
    else:
        start_angle = -180.0

    residual = _sector_residual(xs, ys, center, shared_radius, count, sector_angle, start_angle)
    certainty = _sector_certainty(residual, shared_radius, allow_exact=allow_exact)
    confidence = max(0.0, min(1.0, 1.0 - residual / max(shared_radius, 1.0)))
    geometry = sector_document(
        candidate_id,
        center=center,
        radius=shared_radius,
        sector_count=count,
        sector_angle_deg=sector_angle,
        start_angle_deg=start_angle,
    )
    return FitCandidate(
        id=candidate_id,
        kind="sectors",
        parameters={
            "center": [cx, cy],
            "radius": shared_radius,
            "sectorCount": count,
            "sectorAngle": sector_angle,
            "startAngle": start_angle,
            "shared": True,
        },
        residual=round(residual, 6),
        confidence=round(confidence, 6),
        certainty=certainty,
        geometry=geometry,
    )


def _best_sector_count(smooth: np.ndarray) -> tuple[int, float]:
    n_bins = len(smooth)
    best_n, best_score = 0, -1.0
    centered = smooth - np.mean(smooth)
    if np.allclose(centered, 0):
        return 0, 0.0
    for n in range(3, 13):
        shift = n_bins // n
        rolled = np.roll(centered, shift)
        score = float(np.dot(centered, rolled) / (np.linalg.norm(centered) ** 2 + 1e-9))
        # Also check 2*shift for stronger periodicity.
        rolled2 = np.roll(centered, 2 * shift)
        score2 = float(np.dot(centered, rolled2) / (np.linalg.norm(centered) ** 2 + 1e-9))
        combined = score + 0.5 * score2
        if combined > best_score:
            best_score = combined
            best_n = n
    return best_n, best_score


def _sector_residual(
    xs: np.ndarray,
    ys: np.ndarray,
    center: tuple[float, float],
    radius: float,
    sector_count: int,
    sector_angle_deg: float,
    start_angle_deg: float,
) -> float:
    """Mean distance of FG pixels to the nearest ideal sector wedge."""
    cx, cy = center
    n = max(1, int(sector_count))
    step = 360.0 / n
    span = float(sector_angle_deg)
    angles = np.degrees(np.arctan2(ys.astype(np.float64) - cy, xs.astype(np.float64) - cx))
    radii = np.hypot(xs.astype(np.float64) - cx, ys.astype(np.float64) - cy)

    # Normalize each pixel angle into the sector frame.
    residuals = []
    for angle, rad in zip(angles, radii, strict=False):
        # Find nearest sector start.
        rel = (angle - start_angle_deg) % 360.0
        sector_index = int(rel // step)
        local = rel - sector_index * step
        # Angular distance outside the wedge.
        if local <= span:
            ang_err = 0.0
        else:
            ang_err = min(local - span, step - local)
        # Convert angular error to arc length at this radius.
        arc_err = math.radians(ang_err) * rad
        rad_err = abs(rad - radius) if rad > radius else 0.0
        # Interior points only pay for angular miss; outer rim also radius.
        residuals.append(math.hypot(arc_err, rad_err * 0.25))
    if not residuals:
        return float("inf")
    return float(np.mean(residuals))


def _sector_certainty(residual: float, radius: float, *, allow_exact: bool) -> Certainty:
    if radius <= 0:
        return "unavailable"
    ratio = residual / radius
    if allow_exact and ratio <= 0.01:
        return "exact"
    if ratio <= CIRCLE_RADIUS_TOLERANCE:
        return "tolerance"
    if ratio <= 0.1:
        return "inferred"
    return "raster"
