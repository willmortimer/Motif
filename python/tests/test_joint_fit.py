"""Joint circle refinement: shared center for near-concentric samples.

The ``reference.segment-fit`` router lives in
``motif_server.api.segment_fit.build_segment_fit_router``; the parent mounts it
into ``create_app``. Until then this module covers ``joint_refine_circles`` only.
"""

from __future__ import annotations

import math

import numpy as np

from motif_server.fitting.joint import joint_refine_circles
from motif_server.fitting.models import CONCENTRIC_CENTER_TOLERANCE


def _noisy_circle_samples(
    cx: float,
    cy: float,
    radius: float,
    *,
    n: int = 72,
    seed: int = 0,
    center_jitter: float = 0.6,
    radial_noise: float = 0.35,
) -> tuple[list[list[float]], list[float], float]:
    """Sample a circle with noisy radii and a slightly offset seed center."""
    rng = np.random.default_rng(seed)
    seed_center = [
        cx + float(rng.uniform(-center_jitter, center_jitter)),
        cy + float(rng.uniform(-center_jitter, center_jitter)),
    ]
    points: list[list[float]] = []
    for i in range(n):
        ang = 2.0 * math.pi * i / n
        r = radius + float(rng.normal(0.0, radial_noise))
        points.append([cx + r * math.cos(ang), cy + r * math.sin(ang)])
    return points, seed_center, radius + float(rng.normal(0.0, 0.2))


def test_joint_refine_circles_shares_one_center() -> None:
    true_cx, true_cy = 100.0, 80.0
    r_outer, r_inner = 40.0, 22.0

    outer_pts, outer_seed, outer_r0 = _noisy_circle_samples(
        true_cx, true_cy, r_outer, seed=11
    )
    inner_pts, inner_seed, inner_r0 = _noisy_circle_samples(
        true_cx, true_cy, r_inner, seed=29
    )

    # Seeds stay within the documented concentric merge tolerance.
    assert math.hypot(outer_seed[0] - inner_seed[0], outer_seed[1] - inner_seed[1]) <= (
        2.0 * CONCENTRIC_CENTER_TOLERANCE
    )

    refined = joint_refine_circles(
        [
            {"id": "outer", "center": outer_seed, "radius": outer_r0, "points": outer_pts},
            {"id": "inner", "center": inner_seed, "radius": inner_r0, "points": inner_pts},
        ]
    )

    assert len(refined) == 2
    c0 = refined[0]["center"]
    c1 = refined[1]["center"]
    assert c0[0] == c1[0]
    assert c0[1] == c1[1]

    radii = sorted(float(item["radius"]) for item in refined)
    assert radii[0] != radii[1]
    assert abs(radii[0] - r_inner) < 1.5
    assert abs(radii[1] - r_outer) < 1.5
    assert math.hypot(c0[0] - true_cx, c0[1] - true_cy) < 1.0
