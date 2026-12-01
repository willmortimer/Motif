"""Segment-fit: mixed shield spans and near-circle hypothesis retention."""

from __future__ import annotations

import math

from motif_server.fitting.segments import segment_contour


def _sample_line(
    x0: float, y0: float, x1: float, y1: float, n: int
) -> list[tuple[float, float]]:
    if n < 2:
        return [(x0, y0)]
    return [
        (x0 + (x1 - x0) * (i / (n - 1)), y0 + (y1 - y0) * (i / (n - 1)))
        for i in range(n)
    ]


def _sample_circular_arc(
    cx: float,
    cy: float,
    radius: float,
    start_deg: float,
    end_deg: float,
    n: int,
) -> list[tuple[float, float]]:
    points: list[tuple[float, float]] = []
    for i in range(n):
        t = i / max(n - 1, 1)
        ang = math.radians(start_deg + (end_deg - start_deg) * t)
        points.append((cx + radius * math.cos(ang), cy + radius * math.sin(ang)))
    return points


def _arc_from(
    start: tuple[float, float],
    cx: float,
    cy: float,
    end_deg: float,
    n: int,
) -> list[tuple[float, float]]:
    """Circular arc starting exactly at ``start`` around ``(cx, cy)``."""
    radius = math.hypot(start[0] - cx, start[1] - cy)
    start_deg = math.degrees(math.atan2(start[1] - cy, start[0] - cx))
    # Choose the signed sweep that lands near end_deg (shortest path bias).
    sweep = (end_deg - start_deg + 180.0) % 360.0 - 180.0
    return _sample_circular_arc(cx, cy, radius, start_deg, start_deg + sweep, n)


def _sample_cubic(
    p0: tuple[float, float],
    c1: tuple[float, float],
    c2: tuple[float, float],
    p3: tuple[float, float],
    n: int,
) -> list[tuple[float, float]]:
    points: list[tuple[float, float]] = []
    for i in range(n):
        t = i / max(n - 1, 1)
        u = 1.0 - t
        x = (
            u**3 * p0[0]
            + 3 * u**2 * t * c1[0]
            + 3 * u * t**2 * c2[0]
            + t**3 * p3[0]
        )
        y = (
            u**3 * p0[1]
            + 3 * u**2 * t * c1[1]
            + 3 * u * t**2 * c2[1]
            + t**3 * p3[1]
        )
        points.append((x, y))
    return points


def _concat(parts: list[list[tuple[float, float]]]) -> list[tuple[float, float]]:
    out: list[tuple[float, float]] = []
    for part in parts:
        if not part:
            continue
        if not out:
            out.extend(part)
            continue
        out.extend(part[1:])
    if out and (
        (out[0][0] - out[-1][0]) ** 2 + (out[0][1] - out[-1][1]) ** 2 > 1e-8
    ):
        out.append(out[0])
    return out


def build_shield_outline() -> list[tuple[float, float]]:
    """Closed shield: two straight sides, two circular arcs, cubic bottom, tiny corners.

    Built sequentially with G0 joins and intentional tangent breaks at primitive
    boundaries so segmentation can recover matching spans.
    """
    corner_r = 10.0

    tl_corner = _sample_circular_arc(90.0, 60.0, corner_r, 180.0, 270.0, 16)
    top_line = _sample_line(tl_corner[-1][0], tl_corner[-1][1], 210.0, 50.0, 48)
    tr_corner = _arc_from(top_line[-1], 210.0, 60.0, 0.0, 16)

    # Right circular shoulder, then right straight side.
    right_arc = _arc_from(tr_corner[-1], 195.0, 125.0, 55.0, 60)
    right_line = _sample_line(
        right_arc[-1][0], right_arc[-1][1], 188.0, 200.0, 40
    )

    # Asymmetric cubic belly — distinct from circular/ellipse arcs.
    bottom_end = (112.0, 200.0)
    bottom_cubic = _sample_cubic(
        right_line[-1],
        (240.0, 250.0),
        (50.0, 310.0),
        bottom_end,
        72,
    )

    left_line = _sample_line(
        bottom_cubic[-1][0], bottom_cubic[-1][1], 102.0, 135.0, 40
    )
    left_arc = _arc_from(left_line[-1], 105.0, 125.0, 250.0, 60)

    # Close onto the top-left corner start with a short tangent-break join if needed.
    close = _sample_line(
        left_arc[-1][0], left_arc[-1][1], tl_corner[0][0], tl_corner[0][1], 8
    )

    return _concat(
        [
            tl_corner,
            top_line,
            tr_corner,
            right_arc,
            right_line,
            bottom_cubic,
            left_line,
            left_arc,
            close,
        ]
    )


def build_near_circle_polyline(
    *,
    cx: float = 100.0,
    cy: float = 100.0,
    radius: float = 60.0,
    n: int = 180,
    wobble: float = 0.008,
) -> list[tuple[float, float]]:
    """Almost-circular closed polyline (slight radial wobble, not a perfect circle)."""
    points: list[tuple[float, float]] = []
    for i in range(n):
        ang = 2.0 * math.pi * i / n
        r = radius * (1.0 + 0.02 * math.cos(2.0 * ang) + wobble * math.sin(5.0 * ang))
        points.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    return points


def test_shield_top_hypotheses_include_line_arc_cubic() -> None:
    shield = build_shield_outline()
    report = segment_contour(shield, contour_id="shield")

    assert report.schemaVersion == 1
    assert report.contourId == "shield"
    # Mixed contour must not collapse to a single primitive span.
    assert len(report.spans) >= 3

    for span in report.spans:
        assert span.hypotheses, "each span keeps ranked hypotheses"
        assert all(h.certainty in {"tolerance", "raster", "inferred"} for h in span.hypotheses)
        assert all(h.certainty != "exact" for h in span.hypotheses)
        losses = [h.selectionLoss for h in span.hypotheses]
        assert losses == sorted(losses)

    top_kinds = {span.hypotheses[0].kind for span in report.spans}
    assert "line" in top_kinds
    assert "circular-arc" in top_kinds
    assert "cubic" in top_kinds


def test_near_circle_keeps_circle_ellipse_cubic_hypotheses() -> None:
    poly = build_near_circle_polyline()
    report = segment_contour(poly, contour_id="near-circle")

    assert report.spans, "near-circle yields at least one span"

    kinds: set[str] = set()
    for span in report.spans:
        kinds.update(h.kind for h in span.hypotheses)
        assert all(h.certainty in {"tolerance", "raster", "inferred"} for h in span.hypotheses)

    assert "circular-arc" in kinds
    assert "ellipse-arc" in kinds
    assert "cubic" in kinds

    primary = max(report.spans, key=lambda s: abs(s.end - s.start))
    primary_kinds = {h.kind for h in primary.hypotheses}
    assert {"circular-arc", "ellipse-arc", "cubic"} <= primary_kinds
    assert len(primary.hypotheses) >= 3
    assert [h.selectionLoss for h in primary.hypotheses] == sorted(
        h.selectionLoss for h in primary.hypotheses
    )
