"""Region-mask PNG encoding helpers."""

from __future__ import annotations

import cv2
import numpy as np


def render_region_mask(label_map: np.ndarray, palette_bgra: list[tuple[int, int, int, int]]) -> np.ndarray:
    """Paint one BGRA color per positive label; background stays transparent."""
    height, width = label_map.shape
    mask = np.zeros((height, width, 4), dtype=np.uint8)
    for numeric in sorted({int(v) for v in np.unique(label_map) if int(v) > 0}):
        color = palette_bgra[(numeric - 1) % len(palette_bgra)]
        mask[label_map == numeric] = color
    return mask


def encode_region_mask_png(region_mask_bgra: np.ndarray) -> bytes:
    """Encode a BGRA region mask as PNG bytes (alpha preserved)."""
    ok, encoded = cv2.imencode(".png", region_mask_bgra)
    if not ok:
        raise ValueError("failed to encode region-mask PNG")
    return encoded.tobytes()
