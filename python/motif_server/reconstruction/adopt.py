"""Emit candidate SVG artifacts and human-readable Motif design modules."""

from __future__ import annotations

import json
import math
from typing import Any


def build_candidate_svg(
    *,
    candidate: dict[str, Any] | None,
    geometry: dict[str, Any] | None,
    canvas: int = 256,
    fill: str = "#111111",
) -> str:
    """Return a concrete SVG string for an immutable study candidate artifact."""
    kind = "circle"
    params: dict[str, Any] = {}
    if candidate is not None:
        kind = str(candidate.get("kind") or "circle")
        raw_params = candidate.get("parameters")
        if isinstance(raw_params, dict):
            params = dict(raw_params)

    # Prefer geometry paths when present (composition / exact fit documents).
    from_geometry = _svg_from_geometry(geometry, fill=fill)
    if from_geometry is not None:
        body = from_geometry
    else:
        body = _svg_body(kind=kind, params=params, geometry=geometry, canvas=canvas)
        body = body.replace("${fill}", fill)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{canvas}" height="{canvas}" '
        f'viewBox="0 0 {canvas} {canvas}" role="img" aria-label="Study candidate">'
        f"{body}"
        f"</svg>"
    )


def build_adopted_design_source(
    *,
    candidate: dict[str, Any] | None,
    geometry: dict[str, Any] | None,
    design_id: str = "adopted-mark",
    canvas: int = 256,
) -> str:
    """Return TypeScript source using ``defineDesign`` that a human can read."""
    kind = "circle"
    params: dict[str, Any] = {}
    if candidate is not None:
        kind = str(candidate.get("kind") or "circle")
        raw_params = candidate.get("parameters")
        if isinstance(raw_params, dict):
            params = dict(raw_params)

    # Same markup as the immutable candidate artifact. `${fill}` is for the
    # design module's template literal, not for this Python string.
    svg = build_candidate_svg(
        candidate=candidate,
        geometry=geometry,
        canvas=canvas,
        fill="${fill}",
    ).replace("`", "")
    fill_default = "#111111"
    meta = {
        "kind": kind,
        "parameters": _public_params(params),
    }
    meta_comment = json.dumps(meta, sort_keys=True, separators=(",", ": "))
    design_id_literal = design_id.replace("\\", "").replace('"', "")
    kind_literal = kind.replace("\\", "").replace('"', "")

    return f'''import {{ defineDesign, defineVariant }} from "motif";

/**
 * Adopted reconstruction mark.
 * Fitted summary: {meta_comment}
 * Written by Motif study.adopt — edit freely; study.promote does not rewrite this file.
 */
export default defineDesign({{
  id: "{design_id_literal}",
  title: "Adopted mark",
  description: "Reconstructed from a reference raster via Motif reconstruction study.",
  tags: ["reconstruction", "adopted", "{kind_literal}"],
  adapter: "svg-string",
  canvas: {{
    width: {canvas},
    height: {canvas},
    background: "transparent",
  }},
  args: {{
    fill: {{ type: "color", default: "{fill_default}" }},
  }},
  render(ctx) {{
    const fill = String(ctx.args.fill);
    return `{svg}`;
  }},
}});

export const Default = defineVariant({{
  id: "default",
  title: "Default",
  status: "candidate",
  args: {{}},
}});
'''


def _public_params(params: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in params.items():
        if key == "vertices" and isinstance(value, list):
            out["vertexCount"] = len(value)
            continue
        if isinstance(value, float):
            out[key] = round(value, 4)
        else:
            out[key] = value
    return out


def _svg_from_geometry(geometry: dict[str, Any] | None, *, fill: str) -> str | None:
    if not isinstance(geometry, dict):
        return None
    paths = geometry.get("paths")
    if not isinstance(paths, list) or not paths:
        return None
    parts: list[str] = []
    for path in paths:
        if not isinstance(path, dict):
            continue
        d = _segments_to_d(path.get("segments"))
        if not d:
            continue
        fill_rule = path.get("fillRule") or "nonzero"
        parts.append(
            f'<path d="{d}" fill="{fill}" fill-rule="{fill_rule}"/>'
        )
    if not parts:
        return None
    return "".join(parts)


def _segments_to_d(segments: object) -> str:
    if not isinstance(segments, list):
        return ""
    commands: list[str] = []
    for seg in segments:
        if not isinstance(seg, dict):
            continue
        kind = seg.get("type")
        if kind == "move":
            to = seg.get("to") or [0, 0]
            commands.append(f"M {_fmt(float(to[0]))} {_fmt(float(to[1]))}")
        elif kind == "line":
            to = seg.get("to") or [0, 0]
            commands.append(f"L {_fmt(float(to[0]))} {_fmt(float(to[1]))}")
        elif kind == "quadratic":
            control = seg.get("control") or [0, 0]
            to = seg.get("to") or [0, 0]
            commands.append(
                f"Q {_fmt(float(control[0]))} {_fmt(float(control[1]))} "
                f"{_fmt(float(to[0]))} {_fmt(float(to[1]))}"
            )
        elif kind == "cubic":
            c1 = seg.get("control1") or [0, 0]
            c2 = seg.get("control2") or [0, 0]
            to = seg.get("to") or [0, 0]
            commands.append(
                f"C {_fmt(float(c1[0]))} {_fmt(float(c1[1]))} "
                f"{_fmt(float(c2[0]))} {_fmt(float(c2[1]))} "
                f"{_fmt(float(to[0]))} {_fmt(float(to[1]))}"
            )
        elif kind == "arc":
            radii = seg.get("radii") or [0, 0]
            to = seg.get("to") or [0, 0]
            large = 1 if seg.get("largeArc") else 0
            sweep = 1 if seg.get("sweep") else 0
            rotation = float(seg.get("rotation") or 0.0)
            commands.append(
                f"A {_fmt(float(radii[0]))} {_fmt(float(radii[1]))} {_fmt(rotation)} "
                f"{large} {sweep} {_fmt(float(to[0]))} {_fmt(float(to[1]))}"
            )
        elif kind == "close":
            commands.append("Z")
    return " ".join(commands)


def _svg_body(
    *,
    kind: str,
    params: dict[str, Any],
    geometry: dict[str, Any] | None,
    canvas: int,
) -> str:
    if kind == "sectors":
        return _sectors_body(params, canvas)
    if kind in ("circle", "ellipse"):
        return _circle_body(params, canvas)
    if kind == "polygon":
        return _polygon_body(params)
    # Fall back to a circle from geometry bounds when kind is unknown.
    if geometry and isinstance(geometry.get("bounds"), dict):
        bounds = geometry["bounds"]
        cx = float(bounds.get("x", 0)) + float(bounds.get("width", canvas)) / 2.0
        cy = float(bounds.get("y", 0)) + float(bounds.get("height", canvas)) / 2.0
        r = min(float(bounds.get("width", canvas)), float(bounds.get("height", canvas))) / 2.0
        return (
            f'<circle cx="{_fmt(cx)}" cy="{_fmt(cy)}" r="{_fmt(r)}" fill="${{fill}}"/>'
        )
    r = canvas * 0.3125
    return f'<circle cx="{canvas / 2}" cy="{canvas / 2}" r="{_fmt(r)}" fill="${{fill}}"/>'


def _circle_body(params: dict[str, Any], canvas: int) -> str:
    center = params.get("center") or [canvas / 2, canvas / 2]
    if isinstance(center, (list, tuple)) and len(center) >= 2:
        cx, cy = float(center[0]), float(center[1])
    else:
        cx = cy = canvas / 2
    if "radius" in params:
        r = abs(float(params["radius"]))
    elif "radii" in params and isinstance(params["radii"], (list, tuple)):
        r = abs(float(params["radii"][0]))
    else:
        r = canvas * 0.3125
    return f'<circle cx="{_fmt(cx)}" cy="{_fmt(cy)}" r="{_fmt(r)}" fill="${{fill}}"/>'


def _sectors_body(params: dict[str, Any], canvas: int) -> str:
    center = params.get("center") or [canvas / 2, canvas / 2]
    if isinstance(center, (list, tuple)) and len(center) >= 2:
        cx, cy = float(center[0]), float(center[1])
    else:
        cx = cy = canvas / 2
    r = abs(float(params.get("radius", canvas * 0.35)))
    n = max(1, int(params.get("sectorCount", 6)))
    span = float(params.get("sectorAngle", 360.0 / n))
    start0 = float(params.get("startAngle", -90.0))
    step = 360.0 / n
    parts: list[str] = []
    for i in range(n):
        start = math.radians(start0 + i * step)
        end = math.radians(start0 + i * step + span)
        x0 = cx + r * math.cos(start)
        y0 = cy + r * math.sin(start)
        x1 = cx + r * math.cos(end)
        y1 = cy + r * math.sin(end)
        large = 1 if abs(span) > 180 else 0
        sweep = 1 if span >= 0 else 0
        d = (
            f"M {_fmt(cx)} {_fmt(cy)} L {_fmt(x0)} {_fmt(y0)} "
            f"A {_fmt(r)} {_fmt(r)} 0 {large} {sweep} {_fmt(x1)} {_fmt(y1)} Z"
        )
        parts.append(f'<path d="{d}" fill="${{fill}}"/>')
    return "".join(parts)


def _polygon_body(params: dict[str, Any]) -> str:
    vertices = params.get("vertices") or []
    if not isinstance(vertices, list) or not vertices:
        return '<circle cx="128" cy="128" r="80" fill="${fill}"/>'
    pts = " ".join(
        f"{_fmt(float(v[0]))},{_fmt(float(v[1]))}"
        for v in vertices
        if isinstance(v, (list, tuple)) and len(v) >= 2
    )
    return f'<polygon points="{pts}" fill="${{fill}}"/>'


def _fmt(value: float) -> str:
    text = f"{value:.4f}".rstrip("0").rstrip(".")
    return text if text else "0"
