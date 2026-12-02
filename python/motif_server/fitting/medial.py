"""Advisory medial-axis centerline measurements from a binary mask.

Not adopted into the reconstruction pipeline; callers treat results as advisory.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage
from skimage.morphology import medial_axis

# 8-neighborhood without the center pixel.
_NEIGHBOR_KERNEL = np.array(
    [
        [1, 1, 1],
        [1, 0, 1],
        [1, 1, 1],
    ],
    dtype=np.int32,
)


def measure_centerline(mask: np.ndarray) -> dict:
    """Measure medial-axis centerline stats for a boolean foreground mask.

    Uses ``skimage.morphology.medial_axis`` with ``return_distance=True``.

    Returns a dict with:

    - ``distanceMax``: max distance on the skeleton (stroke half-width estimate)
    - ``skeletonPixelCount``: number of skeleton pixels
    - ``branchCount``: skeleton pixels with more than two 8-connected neighbors
    - ``adopted``: always ``False`` (advisory only)
    """
    foreground = np.asarray(mask, dtype=bool)
    if foreground.ndim != 2:
        raise ValueError("mask must be a 2-D array")

    if not np.any(foreground):
        return {
            "distanceMax": 0.0,
            "skeletonPixelCount": 0,
            "branchCount": 0,
            "adopted": False,
        }

    skeleton, distance = medial_axis(foreground, return_distance=True)
    skeleton_bool = skeleton.astype(bool, copy=False)
    skeleton_pixel_count = int(np.count_nonzero(skeleton_bool))

    if skeleton_pixel_count == 0:
        distance_max = 0.0
        branch_count = 0
    else:
        distance_max = float(np.max(distance[skeleton_bool]))
        branch_count = _count_branch_pixels(skeleton_bool)

    return {
        "distanceMax": distance_max,
        "skeletonPixelCount": skeleton_pixel_count,
        "branchCount": branch_count,
        "adopted": False,
    }


def _count_branch_pixels(skeleton: np.ndarray) -> int:
    """Count skeleton pixels whose 8-neighborhood has more than two skeleton neighbors."""
    neighbor_counts = ndimage.convolve(
        skeleton.astype(np.int32, copy=False),
        _NEIGHBOR_KERNEL,
        mode="constant",
        cval=0,
    )
    return int(np.count_nonzero(skeleton & (neighbor_counts > 2)))
