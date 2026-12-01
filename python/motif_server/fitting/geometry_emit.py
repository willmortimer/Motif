"""Emit contract GeometryDocument JSON (camelCase, schemaVersion 1)."""

from __future__ import annotations

import math
from typing import Any

Point = tuple[float, float]


def empty_document(doc_id: str) -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "id": doc_id,
        "paths": [],
        "bounds": {"x": 0.0, "y": 0.0, "width": 0.0, "height": 0.0},
    }


def bounds_from_points(points: list[Point]) -> dict[str, float]:
    if not points:
        return {"x": 0.0, "y": 0.0, "width": 0.0, "height": 0.0}
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    return {
        "x": float(min_x),
        "y": float(min_y),
        "width": float(max_x - min_x),
        "height": float(max_y - min_y),
    }


def _circle_segments(center: Point, radius: float) -> list[dict[str, Any]]:
    """Two SVG half-arcs closing a full circle."""
    r = abs(float(radius))
    cx, cy = float(center[0]), float(center[1])
    right: Point = (cx + r, cy)
    left: Point = (cx - r, cy)
    return [
        {"type": "move", "to": [right[0], right[1]]},
        {
            "type": "arc",
            "radii": [r, r],
            "rotation": 0.0,
            "largeArc": False,
            "sweep": True,
            "to": [left[0], left[1]],
        },
        {
            "type": "arc",
            "radii": [r, r],
            "rotation": 0.0,
            "largeArc": False,
            "sweep": True,
            "to": [right[0], right[1]],
        },
        {"type": "close"},
    ]


def circle_document(
    doc_id: str,
    *,
    center: Point,
    radius: float,
    path_id: str | None = None,
) -> dict[str, Any]:
    """Full circle as two SVG arcs (same construction as @motif/geometry)."""
    r = abs(float(radius))
    cx, cy = float(center[0]), float(center[1])
    path = {
        "id": path_id or f"{doc_id}:circle",
        "fillRule": "nonzero",
        "segments": _circle_segments(center, r),
    }
    return {
        "schemaVersion": 1,
        "id": doc_id,
        "paths": [path],
        "bounds": {"x": cx - r, "y": cy - r, "width": 2 * r, "height": 2 * r},
    }


def annulus_document(
    doc_id: str,
    *,
    center: Point,
    outer_radius: float,
    inner_radius: float,
    path_id: str | None = None,
) -> dict[str, Any]:
    """Ring: outer circle minus hole via evenodd (not a filled disk)."""
    outer = abs(float(outer_radius))
    inner = abs(float(inner_radius))
    cx, cy = float(center[0]), float(center[1])
    segments = _circle_segments(center, outer) + _circle_segments(center, inner)
    path = {
        "id": path_id or f"{doc_id}:annulus",
        "fillRule": "evenodd",
        "segments": segments,
    }
    return {
        "schemaVersion": 1,
        "id": doc_id,
        "paths": [path],
        "bounds": {
            "x": cx - outer,
            "y": cy - outer,
            "width": 2 * outer,
            "height": 2 * outer,
        },
    }


def composition_document(
    doc_id: str,
    *,
    filled: list[tuple[Point, float]],
    holes: list[tuple[Point, float]],
    islands: list[tuple[Point, float]],
) -> dict[str, Any]:
    """Compose outer fills, holes (evenodd), and island primitives."""
    paths: list[dict[str, Any]] = []
    extent_points: list[Point] = []

    if filled or holes:
        segments: list[dict[str, Any]] = []
        for center, radius in filled:
            segments.extend(_circle_segments(center, radius))
            r = abs(float(radius))
            cx, cy = float(center[0]), float(center[1])
            extent_points.extend([(cx - r, cy - r), (cx + r, cy + r)])
        for center, radius in holes:
            segments.extend(_circle_segments(center, radius))
            r = abs(float(radius))
            cx, cy = float(center[0]), float(center[1])
            extent_points.extend([(cx - r, cy - r), (cx + r, cy + r)])
        paths.append(
            {
                "id": f"{doc_id}:shell",
                "fillRule": "evenodd" if holes else "nonzero",
                "segments": segments,
            }
        )

    for index, (center, radius) in enumerate(islands):
        r = abs(float(radius))
        cx, cy = float(center[0]), float(center[1])
        extent_points.extend([(cx - r, cy - r), (cx + r, cy + r)])
        paths.append(
            {
                "id": f"{doc_id}:island#{index}",
                "fillRule": "nonzero",
                "segments": _circle_segments(center, r),
            }
        )

    return {
        "schemaVersion": 1,
        "id": doc_id,
        "paths": paths,
        "bounds": bounds_from_points(extent_points),
    }


def _polar(center: Point, radius: float, angle_rad: float) -> Point:
    return (
        center[0] + radius * math.cos(angle_rad),
        center[1] + radius * math.sin(angle_rad),
    )


def sector_document(
    doc_id: str,
    *,
    center: Point,
    radius: float,
    sector_count: int,
    sector_angle_deg: float,
    start_angle_deg: float = 0.0,
) -> dict[str, Any]:
    """N identical pie wedges sharing one radius and angle (joint fit result)."""
    n = max(1, int(sector_count))
    r = abs(float(radius))
    cx, cy = float(center[0]), float(center[1])
    center_pt: Point = (cx, cy)
    span = float(sector_angle_deg)
    step = 360.0 / n
    paths: list[dict[str, Any]] = []
    points: list[Point] = [center_pt]

    for i in range(n):
        start = start_angle_deg + i * step
        end = start + span
        start_rad = math.radians(start)
        end_rad = math.radians(end)
        mid_rad = math.radians(start + span / 2.0)
        p0 = _polar(center_pt, r, start_rad)
        p1 = _polar(center_pt, r, end_rad)
        points.extend([p0, p1, _polar(center_pt, r, mid_rad)])
        abs_span = abs(span)
        sweep = span >= 0
        segments: list[dict[str, Any]] = [
            {"type": "move", "to": [p0[0], p0[1]]},
        ]
        if abs_span <= 180.0:
            segments.append(
                {
                    "type": "arc",
                    "radii": [r, r],
                    "rotation": 0.0,
                    "largeArc": False,
                    "sweep": sweep,
                    "to": [p1[0], p1[1]],
                }
            )
        else:
            mid = _polar(center_pt, r, mid_rad)
            segments.append(
                {
                    "type": "arc",
                    "radii": [r, r],
                    "rotation": 0.0,
                    "largeArc": False,
                    "sweep": sweep,
                    "to": [mid[0], mid[1]],
                }
            )
            segments.append(
                {
                    "type": "arc",
                    "radii": [r, r],
                    "rotation": 0.0,
                    "largeArc": False,
                    "sweep": sweep,
                    "to": [p1[0], p1[1]],
                }
            )
        segments.append({"type": "line", "to": [cx, cy]})
        segments.append({"type": "close"})
        paths.append(
            {
                "id": f"{doc_id}:sector#{i}",
                "fillRule": "nonzero",
                "segments": segments,
            }
        )

    return {
        "schemaVersion": 1,
        "id": doc_id,
        "paths": paths,
        "bounds": bounds_from_points(points),
    }


def polygon_document(
    doc_id: str,
    *,
    vertices: list[Point],
    path_id: str | None = None,
) -> dict[str, Any]:
    if not vertices:
        return empty_document(doc_id)
    first = vertices[0]
    segments: list[dict[str, Any]] = [
        {"type": "move", "to": [float(first[0]), float(first[1])]},
    ]
    for vertex in vertices[1:]:
        segments.append(
            {"type": "line", "to": [float(vertex[0]), float(vertex[1])]}
        )
    segments.append({"type": "close"})
    return {
        "schemaVersion": 1,
        "id": doc_id,
        "paths": [
            {
                "id": path_id or f"{doc_id}:polygon",
                "fillRule": "nonzero",
                "segments": segments,
            }
        ],
        "bounds": bounds_from_points([(float(x), float(y)) for x, y in vertices]),
    }


def line_document(
    doc_id: str,
    *,
    start: Point,
    end: Point,
) -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "id": doc_id,
        "paths": [
            {
                "id": f"{doc_id}:line",
                "fillRule": "nonzero",
                "segments": [
                    {"type": "move", "to": [float(start[0]), float(start[1])]},
                    {"type": "line", "to": [float(end[0]), float(end[1])]},
                ],
            }
        ],
        "bounds": bounds_from_points(
            [(float(start[0]), float(start[1])), (float(end[0]), float(end[1]))]
        ),
    }


def ellipse_document(
    doc_id: str,
    *,
    center: Point,
    radii: Point,
    rotation_deg: float = 0.0,
) -> dict[str, Any]:
    """Axis-aligned or rotated ellipse as two SVG arcs."""
    cx, cy = float(center[0]), float(center[1])
    rx, ry = abs(float(radii[0])), abs(float(radii[1]))
    # Approximate extents with the max radius for bounds.
    extent = max(rx, ry)
    right: Point = (cx + rx, cy)
    left: Point = (cx - rx, cy)
    path = {
        "id": f"{doc_id}:ellipse",
        "fillRule": "nonzero",
        "segments": [
            {"type": "move", "to": [right[0], right[1]]},
            {
                "type": "arc",
                "radii": [rx, ry],
                "rotation": float(rotation_deg),
                "largeArc": False,
                "sweep": True,
                "to": [left[0], left[1]],
            },
            {
                "type": "arc",
                "radii": [rx, ry],
                "rotation": float(rotation_deg),
                "largeArc": False,
                "sweep": True,
                "to": [right[0], right[1]],
            },
            {"type": "close"},
        ],
    }
    return {
        "schemaVersion": 1,
        "id": doc_id,
        "paths": [path],
        "bounds": {
            "x": cx - extent,
            "y": cy - extent,
            "width": 2 * extent,
            "height": 2 * extent,
        },
    }
