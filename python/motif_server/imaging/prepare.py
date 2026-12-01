"""Alpha-aware background removal and Lab preparation.

No ICC profile is fetched from the network. If the raster has no embedded
profile, channel values from the decoder are treated as-is for Lab work.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

_NEAR_WHITE = 245
_ALPHA_FG = 8
_BORDER_MATCH = 18.0


@dataclass(frozen=True)
class PreparedImage:
    """Foreground-ready raster in BGRA plus Lab samples for clustering."""

    bgra: np.ndarray
    lab: np.ndarray
    foreground: np.ndarray
    background_mode: str
    color_space_note: str
    width: int
    height: int


def prepare_image(bgra: np.ndarray, *, has_icc_profile: bool) -> PreparedImage:
    """Honor alpha; treat near-white or dominant border color as background."""
    if bgra.ndim != 3 or bgra.shape[2] != 4:
        raise ValueError("prepare_image expects a BGRA image")
    height, width = int(bgra.shape[0]), int(bgra.shape[1])
    bgr = bgra[:, :, :3]
    alpha = bgra[:, :, 3]
    note = (
        "embedded ICC profile present; pixels used as decoded without profile download"
        if has_icc_profile
        else "no embedded ICC profile; pixels used as-is from the decoder"
    )

    if np.any(alpha < 255):
        foreground = alpha >= _ALPHA_FG
        mode = "alpha"
    else:
        near_white = np.all(bgr.astype(np.int16) >= _NEAR_WHITE, axis=2)
        border_color = _dominant_border_color(bgr)
        border_bg = _matches_color(bgr, border_color, _BORDER_MATCH)
        # Prefer near-white when the canvas is white; otherwise use border chroma.
        if float(np.mean(near_white[0, :])) > 0.6 and float(np.mean(near_white[-1, :])) > 0.6:
            foreground = ~near_white
            mode = "near_white"
        else:
            foreground = ~border_bg
            mode = "border"

    # Tiny speckles outside the mark are background.
    foreground = _clean_foreground(foreground)
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    return PreparedImage(
        bgra=bgra,
        lab=lab,
        foreground=foreground.astype(bool),
        background_mode=mode,
        color_space_note=note,
        width=width,
        height=height,
    )


def decode_raster_bytes(data: bytes) -> tuple[np.ndarray, bool]:
    """Decode PNG/JPEG bytes to BGRA and report whether an ICC chunk exists."""
    if not data:
        raise ValueError("empty raster bytes")
    has_icc = _png_has_iccp(data)
    array = np.frombuffer(data, dtype=np.uint8)
    decoded = cv2.imdecode(array, cv2.IMREAD_UNCHANGED)
    if decoded is None:
        raise ValueError("raster bytes could not be decoded")
    return _ensure_bgra(decoded), has_icc


def _ensure_bgra(image: np.ndarray) -> np.ndarray:
    if image.ndim == 2:
        bgr = cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
        alpha = np.full(bgr.shape[:2], 255, dtype=np.uint8)
        return np.dstack([bgr, alpha])
    if image.ndim == 3 and image.shape[2] == 3:
        alpha = np.full(image.shape[:2], 255, dtype=np.uint8)
        return np.dstack([image, alpha])
    if image.ndim == 3 and image.shape[2] == 4:
        return image
    raise ValueError(f"unsupported image shape {image.shape}")


def _dominant_border_color(bgr: np.ndarray) -> np.ndarray:
    top = bgr[0, :, :]
    bottom = bgr[-1, :, :]
    left = bgr[:, 0, :]
    right = bgr[:, -1, :]
    border = np.concatenate([top, bottom, left, right], axis=0)
    # Quantize to reduce noise, then take the mode.
    quantized = (border.astype(np.uint16) // 8) * 8
    packed = (
        (quantized[:, 0].astype(np.uint32) << 16)
        | (quantized[:, 1].astype(np.uint32) << 8)
        | quantized[:, 2].astype(np.uint32)
    )
    values, counts = np.unique(packed, return_counts=True)
    mode = int(values[int(np.argmax(counts))])
    return np.array([(mode >> 16) & 255, (mode >> 8) & 255, mode & 255], dtype=np.uint8)


def _matches_color(bgr: np.ndarray, color: np.ndarray, max_delta: float) -> np.ndarray:
    delta = np.linalg.norm(bgr.astype(np.float32) - color.astype(np.float32), axis=2)
    return delta <= max_delta


def _clean_foreground(mask: np.ndarray) -> np.ndarray:
    uint8 = mask.astype(np.uint8) * 255
    kernel = np.ones((3, 3), dtype=np.uint8)
    opened = cv2.morphologyEx(uint8, cv2.MORPH_OPEN, kernel, iterations=1)
    return opened > 0


def _png_has_iccp(data: bytes) -> bool:
    # PNG signature + IHDR then optional chunks. Look for iCCP without network I/O.
    if len(data) < 8 or data[:8] != b"\x89PNG\r\n\x1a\n":
        return False
    return b"iCCP" in data[: min(len(data), 1_048_576)]
