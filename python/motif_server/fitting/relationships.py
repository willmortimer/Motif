"""Infer geometric relationship hypotheses from fitted / authored primitives.

Every returned hypothesis is unadopted (``adopted=False``). Adoption still
requires ``study.adopt`` with an explicit destination — this module never
writes a design.
"""

from __future__ import annotations

import math
from itertools import combinations
from typing import Any

from motif_server.contracts.models import (
    RelationshipHypothesis,
    RelationshipHypothesisDocument,
    RelationshipKind,
)
from motif_server.fitting.models import CONCENTRIC_CENTER_TOLERANCE

# Angular tolerance (degrees) for parallel / radial / modular checks.
_ANGLE_TOL_DEG = 2.0
# Relative thickness / spacing tolerance.
_REL_TOL = 0.05
# Absolute fallback when scales are tiny.
_ABS_TOL = 1e-6


def infer_relationships(primitives: list[dict]) -> RelationshipHypothesisDocument:
    """Detect geometric relationships among circle / line / sector / arc parts."""
    parts = [_normalize(p) for p in primitives if isinstance(p, dict) and p.get("id")]
    hypotheses: list[RelationshipHypothesis] = []
    hypotheses.extend(_detect_concentric(parts))
    hypotheses.extend(_detect_equal_thickness(parts))
    hypotheses.extend(_detect_parallel(parts))
    hypotheses.extend(_detect_radial_symmetry(parts))
    hypotheses.extend(_detect_bilateral_symmetry(parts))
    hypotheses.extend(_detect_tangency(parts))
    hypotheses.extend(_detect_modular_spacing(parts))
    hypotheses.extend(_detect_repetition(parts))
    return RelationshipHypothesisDocument(schemaVersion=1, hypotheses=hypotheses)


def hypotheses_from_fit_candidates(
    candidates: list[Any],
) -> RelationshipHypothesisDocument:
    """Map fit candidates with geometric parameters into unadopted hypotheses.

    Accepts ``FitCandidate`` instances or plain ``{id, kind, parameters}`` dicts.
    Candidates without center / radius / angle-like parameters are skipped.
    Joint ``sectors`` fits expand into N sector primitives. Nested composition
    ``primitives`` are lifted into the same shape ``infer_relationships`` expects.
    Every returned hypothesis keeps ``adopted=False``.
    """
    primitives: list[dict[str, Any]] = []
    for candidate in candidates:
        primitives.extend(_primitives_from_fit_candidate(candidate))
    return infer_relationships(primitives)


_GEOM_PARAM_KEYS: tuple[str, ...] = (
    "center",
    "radius",
    "radii",
    "thickness",
    "angle",
    "sectorAngle",
    "startAngle",
    "midAngle",
    "orientation",
    "rotation",
    "sharedCenter",
    "start",
    "end",
    "points",
    "sectorCount",
)


def _candidate_payload(candidate: Any) -> dict[str, Any] | None:
    if candidate is None:
        return None
    if hasattr(candidate, "as_dict") and callable(candidate.as_dict):
        payload = candidate.as_dict()
        return payload if isinstance(payload, dict) else None
    if isinstance(candidate, dict):
        return candidate
    # Duck-typed fit candidate (id / kind / parameters attributes).
    candidate_id = getattr(candidate, "id", None)
    kind = getattr(candidate, "kind", None)
    parameters = getattr(candidate, "parameters", None)
    if candidate_id is None or kind is None:
        return None
    return {
        "id": candidate_id,
        "kind": kind,
        "parameters": dict(parameters) if isinstance(parameters, dict) else {},
    }


def _has_geom_params(params: dict[str, Any]) -> bool:
    for key in (
        "center",
        "radius",
        "radii",
        "angle",
        "sectorAngle",
        "startAngle",
        "orientation",
        "sharedCenter",
        "start",
        "end",
        "points",
    ):
        if params.get(key) is not None:
            return True
    return False


def _lift_geom_params(source: dict[str, Any]) -> dict[str, Any]:
    params = dict(source.get("parameters") or {}) if isinstance(source.get("parameters"), dict) else {}
    for key in _GEOM_PARAM_KEYS:
        if key in source and source[key] is not None and key not in params:
            params[key] = source[key]
    # Prefer sharedCenter as center when a part lacks its own.
    if params.get("center") is None and params.get("sharedCenter") is not None:
        params["center"] = params["sharedCenter"]
    return params


def _expand_joint_sectors(candidate_id: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    count_raw = params.get("sectorCount")
    try:
        count = int(count_raw) if count_raw is not None else 0
    except (TypeError, ValueError):
        count = 0
    if count < 2 or params.get("center") is None:
        return []
    sector_angle = params.get("sectorAngle")
    if sector_angle is None:
        sector_angle = 360.0 / count
    start = float(params.get("startAngle") or 0.0)
    step = 360.0 / count
    radius = params.get("radius")
    center = params["center"]
    out: list[dict[str, Any]] = []
    for index in range(count):
        part_params: dict[str, Any] = {
            "center": list(center) if isinstance(center, (list, tuple)) else center,
            "angle": float(sector_angle),
            "sectorAngle": float(sector_angle),
            "startAngle": (start + index * step) % 360.0,
        }
        if radius is not None:
            part_params["radius"] = radius
        out.append(
            {
                "id": f"{candidate_id}-{index}",
                "kind": "sector",
                "parameters": part_params,
            }
        )
    return out


def _primitives_from_fit_candidate(candidate: Any) -> list[dict[str, Any]]:
    payload = _candidate_payload(candidate)
    if payload is None:
        return []
    candidate_id = payload.get("id")
    if candidate_id is None or str(candidate_id).strip() == "":
        return []
    candidate_id = str(candidate_id)
    kind = str(payload.get("kind") or "")
    params = _lift_geom_params(payload)

    nested = params.get("primitives")
    if isinstance(nested, list):
        mapped: list[dict[str, Any]] = []
        for index, part in enumerate(nested):
            if not isinstance(part, dict):
                continue
            part_params = _lift_geom_params(part)
            if not _has_geom_params(part_params):
                continue
            part_kind = str(part.get("kind") or kind or "")
            if not part_kind:
                continue
            part_id = part.get("id") or part.get("componentId") or f"{candidate_id}-{index}"
            if part_kind == "sectors":
                mapped.extend(_expand_joint_sectors(str(part_id), part_params))
                continue
            mapped.append(
                {
                    "id": str(part_id),
                    "kind": "sector" if part_kind == "sectors" else part_kind,
                    "parameters": part_params,
                }
            )
        if mapped:
            return mapped

    if not _has_geom_params(params):
        return []

    if kind == "sectors":
        expanded = _expand_joint_sectors(candidate_id, params)
        if expanded:
            return expanded

    primitive_kind = "sector" if kind == "sectors" else kind
    if not primitive_kind:
        return []
    return [
        {
            "id": candidate_id,
            "kind": primitive_kind,
            "parameters": params,
        }
    ]


def _normalize(raw: dict[str, Any]) -> dict[str, Any]:
    params = dict(raw.get("parameters") or {})
    kind = str(raw.get("kind") or "")
    return {
        "id": str(raw["id"]),
        "kind": kind,
        "parameters": params,
        "center": _as_point(params.get("center")),
        "radius": _as_float(params.get("radius")),
        "thickness": _as_float(params.get("thickness")),
        "angle": _as_float(
            params.get("angle")
            if params.get("angle") is not None
            else params.get("sectorAngle")
        ),
        "orientation": _line_orientation(kind, params),
        "start": _as_point(params.get("start")),
        "end": _as_point(params.get("end")),
        "points": _as_points(params.get("points")),
    }


def _as_float(value: Any) -> float | None:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _as_point(value: Any) -> tuple[float, float] | None:
    if value is None:
        return None
    if isinstance(value, (list, tuple)) and len(value) >= 2:
        try:
            return (float(value[0]), float(value[1]))
        except (TypeError, ValueError):
            return None
    return None


def _as_points(value: Any) -> list[tuple[float, float]]:
    if not isinstance(value, (list, tuple)):
        return []
    points: list[tuple[float, float]] = []
    for item in value:
        pt = _as_point(item)
        if pt is not None:
            points.append(pt)
    return points


def _line_orientation(kind: str, params: dict[str, Any]) -> float | None:
    if kind != "line":
        orient = params.get("orientation")
        return _as_float(orient)
    explicit = _as_float(params.get("orientation"))
    if explicit is not None:
        return explicit % 180.0
    start = _as_point(params.get("start"))
    end = _as_point(params.get("end"))
    points = _as_points(params.get("points"))
    if start is None and len(points) >= 2:
        start, end = points[0], points[-1]
    if start is None or end is None:
        return None
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    if abs(dx) < _ABS_TOL and abs(dy) < _ABS_TOL:
        return None
    return math.degrees(math.atan2(dy, dx)) % 180.0


def _hypothesis(
    *,
    hyp_id: str,
    kind: RelationshipKind,
    participants: list[str],
    parameters: dict[str, Any],
    residual: float,
) -> RelationshipHypothesis:
    return RelationshipHypothesis(
        schemaVersion=1,
        id=hyp_id,
        kind=kind,
        participants=list(participants),
        parameters=parameters,
        residual=float(residual),
        adopted=False,
    )


def _mean_center(centers: list[tuple[float, float]]) -> tuple[float, float]:
    cx = sum(c[0] for c in centers) / len(centers)
    cy = sum(c[1] for c in centers) / len(centers)
    return (cx, cy)


def _center_residual(centers: list[tuple[float, float]], shared: tuple[float, float]) -> float:
    return max(math.hypot(c[0] - shared[0], c[1] - shared[1]) for c in centers)


def _angle_diff_deg(a: float, b: float, *, period: float = 180.0) -> float:
    return abs((a - b + period / 2.0) % period - period / 2.0)


def _detect_concentric(parts: list[dict[str, Any]]) -> list[RelationshipHypothesis]:
    candidates = [
        p
        for p in parts
        if p["kind"] in {"circle", "arc", "sector"} and p["center"] is not None
    ]
    if len(candidates) < 2:
        return []

    # Cluster by near-coincident centers (greedy, deterministic by input order).
    unused = list(candidates)
    clusters: list[list[dict[str, Any]]] = []
    while unused:
        seed = unused.pop(0)
        cluster = [seed]
        kept: list[dict[str, Any]] = []
        for other in unused:
            assert seed["center"] is not None and other["center"] is not None
            dist = math.hypot(
                other["center"][0] - seed["center"][0],
                other["center"][1] - seed["center"][1],
            )
            if dist <= CONCENTRIC_CENTER_TOLERANCE:
                cluster.append(other)
            else:
                kept.append(other)
        unused = kept
        if len(cluster) >= 2:
            clusters.append(cluster)

    out: list[RelationshipHypothesis] = []
    for index, cluster in enumerate(clusters):
        centers = [p["center"] for p in cluster if p["center"] is not None]
        shared = _mean_center(centers)  # type: ignore[arg-type]
        residual = _center_residual(centers, shared)  # type: ignore[arg-type]
        out.append(
            _hypothesis(
                hyp_id=f"concentric-{index}",
                kind="concentric",
                participants=[p["id"] for p in cluster],
                parameters={"center": [shared[0], shared[1]]},
                residual=residual,
            )
        )
    return out


def _detect_equal_thickness(parts: list[dict[str, Any]]) -> list[RelationshipHypothesis]:
    with_thickness = [p for p in parts if p["thickness"] is not None and p["thickness"] > 0]
    if len(with_thickness) < 2:
        return []

    # Group by near-equal thickness.
    unused = list(with_thickness)
    groups: list[list[dict[str, Any]]] = []
    while unused:
        seed = unused.pop(0)
        t0 = float(seed["thickness"])
        group = [seed]
        kept: list[dict[str, Any]] = []
        for other in unused:
            t1 = float(other["thickness"])
            tol = max(_ABS_TOL, _REL_TOL * max(t0, t1))
            if abs(t1 - t0) <= tol:
                group.append(other)
            else:
                kept.append(other)
        unused = kept
        if len(group) >= 2:
            groups.append(group)

    out: list[RelationshipHypothesis] = []
    for index, group in enumerate(groups):
        values = [float(p["thickness"]) for p in group]
        shared = sum(values) / len(values)
        residual = max(abs(v - shared) for v in values)
        out.append(
            _hypothesis(
                hyp_id=f"equal-thickness-{index}",
                kind="equal-thickness",
                participants=[p["id"] for p in group],
                parameters={"thickness": shared},
                residual=residual,
            )
        )
    return out


def _detect_parallel(parts: list[dict[str, Any]]) -> list[RelationshipHypothesis]:
    lines = [p for p in parts if p["kind"] == "line" and p["orientation"] is not None]
    if len(lines) < 2:
        return []

    unused = list(lines)
    groups: list[list[dict[str, Any]]] = []
    while unused:
        seed = unused.pop(0)
        o0 = float(seed["orientation"])
        group = [seed]
        kept: list[dict[str, Any]] = []
        for other in unused:
            o1 = float(other["orientation"])
            if _angle_diff_deg(o0, o1, period=180.0) <= _ANGLE_TOL_DEG:
                group.append(other)
            else:
                kept.append(other)
        unused = kept
        if len(group) >= 2:
            groups.append(group)

    out: list[RelationshipHypothesis] = []
    for index, group in enumerate(groups):
        orients = [float(p["orientation"]) for p in group]
        # Circular mean on [0, 180).
        doubled = [math.radians(o * 2.0) for o in orients]
        mean_sin = sum(math.sin(a) for a in doubled) / len(doubled)
        mean_cos = sum(math.cos(a) for a in doubled) / len(doubled)
        shared = (math.degrees(math.atan2(mean_sin, mean_cos)) / 2.0) % 180.0
        residual = max(_angle_diff_deg(o, shared, period=180.0) for o in orients)
        out.append(
            _hypothesis(
                hyp_id=f"parallel-{index}",
                kind="parallel",
                participants=[p["id"] for p in group],
                parameters={"orientation": shared},
                residual=residual,
            )
        )
    return out


def _sector_start_angle(part: dict[str, Any]) -> float | None:
    params = part["parameters"]
    for key in ("startAngle", "orientation", "angle"):
        value = _as_float(params.get(key))
        if value is not None and key != "angle":
            return value % 360.0
    # Fall back: if only sector angle width is present, no start known.
    if "startAngle" in params:
        return None
    # Authored sectors sometimes store the wedge mid-angle as orientation.
    mid = _as_float(params.get("midAngle"))
    width = part["angle"]
    if mid is not None and width is not None:
        return (mid - width / 2.0) % 360.0
    return _as_float(params.get("startAngle"))


def _detect_radial_symmetry(parts: list[dict[str, Any]]) -> list[RelationshipHypothesis]:
    sectors = [
        p
        for p in parts
        if p["kind"] == "sector" and p["center"] is not None
    ]
    if len(sectors) < 2:
        return []

    # Cluster by shared center first.
    unused = list(sectors)
    clusters: list[list[dict[str, Any]]] = []
    while unused:
        seed = unused.pop(0)
        cluster = [seed]
        kept: list[dict[str, Any]] = []
        for other in unused:
            assert seed["center"] is not None and other["center"] is not None
            dist = math.hypot(
                other["center"][0] - seed["center"][0],
                other["center"][1] - seed["center"][1],
            )
            if dist <= CONCENTRIC_CENTER_TOLERANCE:
                cluster.append(other)
            else:
                kept.append(other)
        unused = kept
        if len(cluster) >= 2:
            clusters.append(cluster)

    out: list[RelationshipHypothesis] = []
    for index, cluster in enumerate(clusters):
        n = len(cluster)
        step = 360.0 / n
        centers = [p["center"] for p in cluster if p["center"] is not None]
        shared = _mean_center(centers)  # type: ignore[arg-type]
        starts = []
        for part in cluster:
            start = _sector_start_angle(part)
            if start is not None:
                starts.append(start)
        # Equal angular spacing: residual from ideal n-fold grid.
        if len(starts) == n:
            starts_sorted = sorted(starts)
            # Align so first start is the origin of the lattice.
            base = starts_sorted[0]
            residuals = []
            for i, start in enumerate(starts_sorted):
                expected = (base + i * step) % 360.0
                residuals.append(_angle_diff_deg(start, expected, period=360.0))
            residual = max(residuals) if residuals else 0.0
            # Also check equal sector widths when available.
            widths = [p["angle"] for p in cluster if p["angle"] is not None]
            sector_angle = None
            if widths:
                sector_angle = sum(float(w) for w in widths) / len(widths)
                residual = max(
                    residual,
                    max(abs(float(w) - sector_angle) for w in widths),
                )
            # Accept when spacing is within tolerance (or starts missing → skip).
            if residual > max(_ANGLE_TOL_DEG * 2.0, step * 0.15) and n > 2:
                # Still emit for near-regular seals; residual carries the miss.
                pass
            parameters: dict[str, Any] = {
                "center": [shared[0], shared[1]],
                "fold": n,
                "rotation": step,
            }
            if sector_angle is not None:
                parameters["sectorAngle"] = sector_angle
            out.append(
                _hypothesis(
                    hyp_id=f"radial-symmetry-{index}",
                    kind="radial-symmetry",
                    participants=[p["id"] for p in cluster],
                    parameters=parameters,
                    residual=float(residual),
                )
            )
        else:
            # Shared center alone still supports radial reading for equal wedges.
            widths = [p["angle"] for p in cluster if p["angle"] is not None]
            if len(widths) == n:
                sector_angle = sum(float(w) for w in widths) / len(widths)
                residual = max(abs(float(w) - sector_angle) for w in widths)
                # Ideal equal partition: widths ≈ step or a shared duty cycle.
                out.append(
                    _hypothesis(
                        hyp_id=f"radial-symmetry-{index}",
                        kind="radial-symmetry",
                        participants=[p["id"] for p in cluster],
                        parameters={
                            "center": [shared[0], shared[1]],
                            "fold": n,
                            "rotation": step,
                            "sectorAngle": sector_angle,
                        },
                        residual=float(residual),
                    )
                )
    return out


def _detect_bilateral_symmetry(parts: list[dict[str, Any]]) -> list[RelationshipHypothesis]:
    """Pair parts that mirror across a vertical, horizontal, or diagonal axis."""
    out: list[RelationshipHypothesis] = []
    index = 0

    # Circles / arcs mirrored across an axis through their midpoint.
    round_parts = [
        p
        for p in parts
        if p["kind"] in {"circle", "arc"}
        and p["center"] is not None
        and p["radius"] is not None
    ]
    for a, b in combinations(round_parts, 2):
        assert a["center"] is not None and b["center"] is not None
        ra, rb = float(a["radius"]), float(b["radius"])
        radius_tol = max(_ABS_TOL, _REL_TOL * max(ra, rb))
        if abs(ra - rb) > radius_tol:
            continue
        ax, ay = a["center"]
        bx, by = b["center"]
        mx, my = (ax + bx) / 2.0, (ay + by) / 2.0
        dx, dy = bx - ax, by - ay
        # Vertical mirror (x flips): dy≈0; horizontal (y flips): dx≈0.
        if abs(dy) <= CONCENTRIC_CENTER_TOLERANCE and abs(dx) > CONCENTRIC_CENTER_TOLERANCE:
            axis = "vertical"
            residual = abs(dy)
            axis_params: dict[str, Any] = {"axis": axis, "x": mx}
        elif abs(dx) <= CONCENTRIC_CENTER_TOLERANCE and abs(dy) > CONCENTRIC_CENTER_TOLERANCE:
            axis = "horizontal"
            residual = abs(dx)
            axis_params = {"axis": axis, "y": my}
        else:
            # Generic: mirror line is the perpendicular bisector.
            length = math.hypot(dx, dy)
            if length <= CONCENTRIC_CENTER_TOLERANCE:
                continue
            axis = "perpendicular-bisector"
            residual = 0.0  # By construction for two equal radii.
            axis_params = {
                "axis": axis,
                "origin": [mx, my],
                "direction": [-dy / length, dx / length],
            }
        out.append(
            _hypothesis(
                hyp_id=f"bilateral-symmetry-{index}",
                kind="bilateral-symmetry",
                participants=[a["id"], b["id"]],
                parameters=axis_params,
                residual=residual,
            )
        )
        index += 1

    # Parallel line pairs with a midline (reflection of midpoints).
    lines = [p for p in parts if p["kind"] == "line" and p["orientation"] is not None]
    for a, b in combinations(lines, 2):
        o0, o1 = float(a["orientation"]), float(b["orientation"])
        if _angle_diff_deg(o0, o1, period=180.0) > _ANGLE_TOL_DEG:
            continue
        mid_a = _line_midpoint(a)
        mid_b = _line_midpoint(b)
        if mid_a is None or mid_b is None:
            continue
        mx, my = (mid_a[0] + mid_b[0]) / 2.0, (mid_a[1] + mid_b[1]) / 2.0
        # Axis parallel to the lines, through the midpoint between them.
        out.append(
            _hypothesis(
                hyp_id=f"bilateral-symmetry-{index}",
                kind="bilateral-symmetry",
                participants=[a["id"], b["id"]],
                parameters={
                    "axis": "between-parallels",
                    "orientation": (o0 + o1) / 2.0,
                    "origin": [mx, my],
                },
                residual=_angle_diff_deg(o0, o1, period=180.0),
            )
        )
        index += 1

    return out


def _line_midpoint(part: dict[str, Any]) -> tuple[float, float] | None:
    if part["start"] is not None and part["end"] is not None:
        return (
            (part["start"][0] + part["end"][0]) / 2.0,
            (part["start"][1] + part["end"][1]) / 2.0,
        )
    if len(part["points"]) >= 2:
        a, b = part["points"][0], part["points"][-1]
        return ((a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0)
    return None


def _detect_tangency(parts: list[dict[str, Any]]) -> list[RelationshipHypothesis]:
    circles = [
        p
        for p in parts
        if p["kind"] in {"circle", "arc"}
        and p["center"] is not None
        and p["radius"] is not None
        and float(p["radius"]) > 0
    ]
    out: list[RelationshipHypothesis] = []
    index = 0
    for a, b in combinations(circles, 2):
        assert a["center"] is not None and b["center"] is not None
        ra, rb = float(a["radius"]), float(b["radius"])
        dist = math.hypot(
            a["center"][0] - b["center"][0],
            a["center"][1] - b["center"][1],
        )
        external = abs(dist - (ra + rb))
        internal = abs(dist - abs(ra - rb))
        tol = max(_ABS_TOL, _REL_TOL * max(ra, rb, dist, 1.0))
        if external <= tol or internal <= tol:
            mode = "external" if external <= internal else "internal"
            residual = min(external, internal)
            out.append(
                _hypothesis(
                    hyp_id=f"tangency-{index}",
                    kind="tangency",
                    participants=[a["id"], b["id"]],
                    parameters={"mode": mode, "distance": dist},
                    residual=residual,
                )
            )
            index += 1
    return out


def _detect_modular_spacing(parts: list[dict[str, Any]]) -> list[RelationshipHypothesis]:
    out: list[RelationshipHypothesis] = []
    index = 0

    # Concentric radii: equal radial steps.
    round_parts = [
        p
        for p in parts
        if p["kind"] in {"circle", "arc"}
        and p["center"] is not None
        and p["radius"] is not None
    ]
    if len(round_parts) >= 3:
        unused = list(round_parts)
        clusters: list[list[dict[str, Any]]] = []
        while unused:
            seed = unused.pop(0)
            cluster = [seed]
            kept: list[dict[str, Any]] = []
            for other in unused:
                assert seed["center"] is not None and other["center"] is not None
                dist = math.hypot(
                    other["center"][0] - seed["center"][0],
                    other["center"][1] - seed["center"][1],
                )
                if dist <= CONCENTRIC_CENTER_TOLERANCE:
                    cluster.append(other)
                else:
                    kept.append(other)
            unused = kept
            if len(cluster) >= 3:
                clusters.append(cluster)
        for cluster in clusters:
            radii = sorted(float(p["radius"]) for p in cluster)
            gaps = [radii[i + 1] - radii[i] for i in range(len(radii) - 1)]
            if not gaps or min(gaps) <= _ABS_TOL:
                continue
            module = sum(gaps) / len(gaps)
            residual = max(abs(g - module) for g in gaps)
            tol = max(_ABS_TOL, _REL_TOL * module)
            if residual <= tol:
                centers = [p["center"] for p in cluster if p["center"] is not None]
                shared = _mean_center(centers)  # type: ignore[arg-type]
                out.append(
                    _hypothesis(
                        hyp_id=f"modular-spacing-{index}",
                        kind="modular-spacing",
                        participants=[p["id"] for p in cluster],
                        parameters={
                            "module": module,
                            "center": [shared[0], shared[1]],
                            "axis": "radial",
                        },
                        residual=residual,
                    )
                )
                index += 1

    # Parallel lines: equal perpendicular spacing.
    lines = [p for p in parts if p["kind"] == "line" and p["orientation"] is not None]
    if len(lines) >= 3:
        unused = list(lines)
        groups: list[list[dict[str, Any]]] = []
        while unused:
            seed = unused.pop(0)
            o0 = float(seed["orientation"])
            group = [seed]
            kept: list[dict[str, Any]] = []
            for other in unused:
                if _angle_diff_deg(o0, float(other["orientation"]), period=180.0) <= _ANGLE_TOL_DEG:
                    group.append(other)
                else:
                    kept.append(other)
            unused = kept
            if len(group) >= 3:
                groups.append(group)
        for group in groups:
            orient = float(group[0]["orientation"])
            # Perpendicular offsets of midpoints onto the normal axis.
            normal = math.radians(orient + 90.0)
            nx, ny = math.cos(normal), math.sin(normal)
            offsets: list[float] = []
            ordered: list[dict[str, Any]] = []
            for part in group:
                mid = _line_midpoint(part)
                if mid is None:
                    continue
                offsets.append(mid[0] * nx + mid[1] * ny)
                ordered.append(part)
            if len(offsets) < 3:
                continue
            paired = sorted(zip(offsets, ordered, strict=True), key=lambda item: item[0])
            offs = [item[0] for item in paired]
            gaps = [offs[i + 1] - offs[i] for i in range(len(offs) - 1)]
            if not gaps or min(gaps) <= _ABS_TOL:
                continue
            module = sum(gaps) / len(gaps)
            residual = max(abs(g - module) for g in gaps)
            tol = max(_ABS_TOL, _REL_TOL * module)
            if residual <= tol:
                out.append(
                    _hypothesis(
                        hyp_id=f"modular-spacing-{index}",
                        kind="modular-spacing",
                        participants=[item[1]["id"] for item in paired],
                        parameters={
                            "module": module,
                            "orientation": orient,
                            "axis": "linear",
                        },
                        residual=residual,
                    )
                )
                index += 1

    return out


def _detect_repetition(parts: list[dict[str, Any]]) -> list[RelationshipHypothesis]:
    """Repeated identical sectors (or other parts) around a shared center."""
    sectors = [p for p in parts if p["kind"] == "sector" and p["center"] is not None]
    if len(sectors) < 2:
        return []

    unused = list(sectors)
    clusters: list[list[dict[str, Any]]] = []
    while unused:
        seed = unused.pop(0)
        cluster = [seed]
        kept: list[dict[str, Any]] = []
        for other in unused:
            assert seed["center"] is not None and other["center"] is not None
            dist = math.hypot(
                other["center"][0] - seed["center"][0],
                other["center"][1] - seed["center"][1],
            )
            if dist <= CONCENTRIC_CENTER_TOLERANCE:
                cluster.append(other)
            else:
                kept.append(other)
        unused = kept
        if len(cluster) >= 2:
            clusters.append(cluster)

    out: list[RelationshipHypothesis] = []
    for index, cluster in enumerate(clusters):
        n = len(cluster)
        centers = [p["center"] for p in cluster if p["center"] is not None]
        shared = _mean_center(centers)  # type: ignore[arg-type]
        center_residual = _center_residual(centers, shared)  # type: ignore[arg-type]

        widths = [p["angle"] for p in cluster if p["angle"] is not None]
        if len(widths) == n:
            sector_angle = sum(float(w) for w in widths) / len(widths)
            angle_residual = max(abs(float(w) - sector_angle) for w in widths)
        else:
            # Equal partition of the circle when widths are omitted.
            sector_angle = 360.0 / n
            angle_residual = 0.0

        radii = [p["radius"] for p in cluster if p["radius"] is not None]
        radius_residual = 0.0
        shared_radius = None
        if radii:
            shared_radius = sum(float(r) for r in radii) / len(radii)
            radius_residual = max(abs(float(r) - shared_radius) for r in radii)

        residual = float(center_residual + angle_residual + radius_residual)
        parameters: dict[str, Any] = {
            "count": n,
            "center": [shared[0], shared[1]],
            "sectorAngle": sector_angle,
            "rotation": 360.0 / n,
        }
        if shared_radius is not None:
            parameters["radius"] = shared_radius

        out.append(
            _hypothesis(
                hyp_id=f"repetition-{index}",
                kind="repetition",
                participants=[p["id"] for p in cluster],
                parameters=parameters,
                residual=residual,
            )
        )
    return out
