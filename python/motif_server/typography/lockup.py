"""Lockup policy: align a mark box and a wordmark box."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from motif_server.typography.errors import TypographyError
from motif_server.typography.registry import RegisteredFont

LockupAlignment = Literal["left", "center", "right"]
LockupArrangement = Literal["horizontal", "vertical"]


@dataclass(frozen=True)
class Box:
    """Axis-aligned box in user units."""

    x: float
    y: float
    width: float
    height: float

    @property
    def right(self) -> float:
        return self.x + self.width

    @property
    def bottom(self) -> float:
        return self.y + self.height

    @property
    def cx(self) -> float:
        return self.x + self.width / 2.0

    @property
    def cy(self) -> float:
        return self.y + self.height / 2.0


@dataclass(frozen=True)
class LockupLayout:
    """Positioned mark and wordmark after lockup alignment."""

    mark: Box
    wordmark: Box
    alignment: LockupAlignment
    arrangement: LockupArrangement
    gap: float
    width: float
    height: float
    vertical_policy: str


def wordmark_cap_height_box(
    font: RegisteredFont,
    *,
    font_size: float,
    width: float,
    x: float = 0.0,
    y: float = 0.0,
) -> Box:
    """Size a wordmark box to the font's cap-height at ``font_size``."""
    scale = font_size / float(font.units_per_em)
    return Box(x=x, y=y, width=width, height=float(font.cap_height) * scale)


def compose_lockup(
    mark: Box,
    wordmark: Box,
    *,
    alignment: LockupAlignment = "left",
    gap: float = 16.0,
    arrangement: LockupArrangement = "horizontal",
) -> LockupLayout:
    """Align ``mark`` and ``wordmark`` boxes.

    Vertical policy is always ``cap-height``: the wordmark box is treated as a
    cap-height band and centered against the mark on the cross-axis for
    horizontal lockups.

    - ``horizontal``: mark left of wordmark; cap-height vertical centering.
      ``alignment`` is recorded and, for ``left``/``right``, biases the band
      toward the top or bottom of the mark instead of the center.
    - ``vertical``: mark above wordmark; ``alignment`` is left/center/right.
    """
    if alignment not in ("left", "center", "right"):
        raise TypographyError(
            "alignment must be 'left', 'center', or 'right'",
            "invalid_request",
        )
    if arrangement not in ("horizontal", "vertical"):
        raise TypographyError(
            "arrangement must be 'horizontal' or 'vertical'",
            "invalid_request",
        )
    if gap < 0:
        raise TypographyError("gap must be >= 0", "invalid_request")

    if arrangement == "horizontal":
        return _horizontal_lockup(mark, wordmark, alignment=alignment, gap=gap)
    return _vertical_lockup(mark, wordmark, alignment=alignment, gap=gap)


def _horizontal_lockup(
    mark: Box,
    wordmark: Box,
    *,
    alignment: LockupAlignment,
    gap: float,
) -> LockupLayout:
    mark0 = Box(0.0, 0.0, mark.width, mark.height)
    if alignment == "left":
        # Cap-height band flush with the top of the mark.
        wy = mark0.y
    elif alignment == "right":
        # Cap-height band flush with the bottom of the mark.
        wy = mark0.bottom - wordmark.height
    else:
        # Default cap-height centering.
        wy = mark0.cy - wordmark.height / 2.0
    word0 = Box(mark0.right + gap, wy, wordmark.width, wordmark.height)

    ymin = min(mark0.y, word0.y)
    mark1 = Box(mark0.x, mark0.y - ymin, mark0.width, mark0.height)
    word1 = Box(word0.x, word0.y - ymin, word0.width, word0.height)
    return LockupLayout(
        mark=mark1,
        wordmark=word1,
        alignment=alignment,
        arrangement="horizontal",
        gap=gap,
        width=word1.right,
        height=max(mark1.bottom, word1.bottom),
        vertical_policy="cap-height",
    )


def _vertical_lockup(
    mark: Box,
    wordmark: Box,
    *,
    alignment: LockupAlignment,
    gap: float,
) -> LockupLayout:
    mark0 = Box(0.0, 0.0, mark.width, mark.height)
    wy = mark0.bottom + gap
    if alignment == "left":
        wx = mark0.x
    elif alignment == "center":
        wx = mark0.cx - wordmark.width / 2.0
    else:
        wx = mark0.right - wordmark.width
    word0 = Box(wx, wy, wordmark.width, wordmark.height)

    xmin = min(mark0.x, word0.x)
    mark1 = Box(mark0.x - xmin, mark0.y, mark0.width, mark0.height)
    word1 = Box(word0.x - xmin, word0.y, word0.width, word0.height)
    return LockupLayout(
        mark=mark1,
        wordmark=word1,
        alignment=alignment,
        arrangement="vertical",
        gap=gap,
        width=max(mark1.right, word1.right),
        height=word1.bottom,
        vertical_policy="cap-height",
    )
