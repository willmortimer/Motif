"""Raster preparation and OpenCV segmentation primitives.

Pixels are used as decoded by OpenCV. No ICC profile is downloaded. When a
file has no embedded profile, Lab/OKLab clustering runs on the raw decoded
channel values as-is.
"""

from __future__ import annotations

from motif_server.imaging.mask import encode_region_mask_png, render_region_mask
from motif_server.imaging.prepare import PreparedImage, prepare_image
from motif_server.imaging.segment import (
    ComponentRecord,
    ContourRecord,
    SceneRecord,
    SegmentResult,
    segment_prepared,
)

__all__ = [
    "ComponentRecord",
    "ContourRecord",
    "PreparedImage",
    "SceneRecord",
    "SegmentResult",
    "encode_region_mask_png",
    "prepare_image",
    "render_region_mask",
    "segment_prepared",
]
