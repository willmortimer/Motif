"""Fail-closed artifact qualification against stored object bytes."""

from __future__ import annotations

import math
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

from motif_server.contracts.models import (
    Diagnostic,
    QualificationMeasurement,
    QualificationReceipt,
)
from motif_server.persistence.artifacts import read_object_bytes
from motif_server.persistence.errors import HashMismatchError
from motif_server.persistence.jsonutil import sha256_hex
from motif_server.persistence.layout import resolve_project_root

_PAINTED_SHAPES = frozenset({"rect", "circle", "path", "polygon", "ellipse"})
_NUMBER = re.compile(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")
_POLICY_PRODUCTION = "logo.production"
_POLICY_SYMMETRY = "logo.symmetry"


def qualify_stored_artifact(
    project_root: Path | str,
    artifact_sha256: str,
    policy_id: str,
    parameters: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Load stored bytes and qualify them. Never trusts a caller hash alone.

    ``parameters`` is accepted for API/job shape compatibility but is never
    treated as measurement evidence (e.g. agent ``claims`` / ``symmetric``).
    """
    _ = parameters  # Agent-supplied claims / facts are not evidence.
    root = resolve_project_root(project_root)
    digest = artifact_sha256 if isinstance(artifact_sha256, str) else ""
    policy = policy_id if isinstance(policy_id, str) else ""

    try:
        data = read_object_bytes(root, digest)
    except HashMismatchError as exc:
        return _receipt(
            policy_id=policy,
            artifact_sha256=digest,
            passed=False,
            missing=[],
            measurements=[],
            diagnostics=[
                _diagnostic(
                    "qualify.hash-mismatch",
                    exc.message,
                )
            ],
        ).model_dump(mode="json")

    if data is None:
        return _receipt(
            policy_id=policy,
            artifact_sha256=digest,
            passed=False,
            missing=["inkBounds"] if policy == _POLICY_PRODUCTION else [],
            measurements=[],
            diagnostics=[
                _diagnostic(
                    "qualify.missing-object",
                    f"artifact object {digest} was not found",
                )
            ],
        ).model_dump(mode="json")

    actual = sha256_hex(data)
    if actual != digest:
        return _receipt(
            policy_id=policy,
            artifact_sha256=digest,
            passed=False,
            missing=[],
            measurements=[],
            diagnostics=[
                _diagnostic(
                    "qualify.hash-mismatch",
                    f"stored bytes hash {actual} does not match {digest}",
                )
            ],
        ).model_dump(mode="json")

    if policy == _POLICY_SYMMETRY:
        # Symmetry is not computed from bytes; agent claims are rejected.
        return _receipt(
            policy_id=policy,
            artifact_sha256=actual,
            passed=False,
            missing=["symmetry"],
            measurements=[],
            diagnostics=[],
        ).model_dump(mode="json")

    if policy == _POLICY_PRODUCTION:
        width = _ink_bounds_width(data)
        if width is None or not math.isfinite(width) or width <= 0:
            return _receipt(
                policy_id=policy,
                artifact_sha256=actual,
                passed=False,
                missing=["inkBounds"],
                measurements=[],
                diagnostics=[
                    _diagnostic(
                        "qualify.missing",
                        "inkBounds was not measured",
                    )
                ],
            ).model_dump(mode="json")
        measurement = QualificationMeasurement(
            name="inkBounds",
            value=float(width),
            unit="px",
            certainty="exact",
            method="stored-bytes",
        )
        return _receipt(
            policy_id=policy,
            artifact_sha256=actual,
            passed=True,
            missing=[],
            measurements=[measurement],
            diagnostics=[],
        ).model_dump(mode="json")

    return _receipt(
        policy_id=policy,
        artifact_sha256=actual,
        passed=False,
        missing=["policy"],
        measurements=[],
        diagnostics=[
            _diagnostic(
                "qualify.unknown-policy",
                f"unknown qualification policy {policy!r}",
            )
        ],
    ).model_dump(mode="json")


def _receipt(
    *,
    policy_id: str,
    artifact_sha256: str,
    passed: bool,
    missing: list[str],
    measurements: list[QualificationMeasurement],
    diagnostics: list[Diagnostic],
) -> QualificationReceipt:
    return QualificationReceipt(
        schemaVersion=1,
        policyId=policy_id,
        artifactSha256=artifact_sha256,
        passed=passed,
        missing=list(missing),
        measurements=list(measurements),
        diagnostics=list(diagnostics),
    )


def _diagnostic(code: str, message: str) -> Diagnostic:
    return Diagnostic(
        schemaVersion=1,
        severity="error",
        code=code,
        message=message,
    )


def _ink_bounds_width(data: bytes) -> float | None:
    """Return painted ink width in px from SVG shape geometry, or None."""
    if not _looks_like_svg(data):
        return None
    try:
        root = ET.fromstring(data)
    except ET.ParseError:
        return None

    min_x = math.inf
    max_x = -math.inf
    found = False
    for element in root.iter():
        name = _local_name(element.tag)
        if name not in _PAINTED_SHAPES:
            continue
        bounds = _shape_x_extent(element, name)
        if bounds is None:
            continue
        x0, x1 = bounds
        if not (math.isfinite(x0) and math.isfinite(x1)):
            continue
        found = True
        min_x = min(min_x, x0, x1)
        max_x = max(max_x, x0, x1)

    if not found:
        return None
    width = max_x - min_x
    if not math.isfinite(width) or width <= 0:
        return None
    return width


def _looks_like_svg(data: bytes) -> bool:
    stripped = data.lstrip()
    if stripped.startswith(b"<?xml"):
        # Declaration may precede the svg root.
        try:
            text = stripped.decode("utf-8", errors="ignore")
        except Exception:
            return False
        lower = text.lstrip().lower()
        return "<svg" in lower[:512]
    return stripped.startswith(b"<svg") or stripped.startswith(b"<SVG")


def _local_name(tag: str) -> str:
    if "}" in tag:
        return tag.rsplit("}", 1)[-1].lower()
    return tag.lower()


def _shape_x_extent(element: ET.Element, name: str) -> tuple[float, float] | None:
    if name == "rect":
        x = _attr_float(element, "x", 0.0)
        width = _attr_float(element, "width", None)
        if width is None:
            return None
        return (x, x + width)
    if name == "circle":
        cx = _attr_float(element, "cx", 0.0)
        r = _attr_float(element, "r", None)
        if r is None:
            return None
        return (cx - r, cx + r)
    if name == "ellipse":
        cx = _attr_float(element, "cx", 0.0)
        rx = _attr_float(element, "rx", None)
        if rx is None:
            return None
        return (cx - rx, cx + rx)
    if name == "polygon":
        xs = _polygon_xs(element.get("points") or "")
        if not xs:
            return None
        return (min(xs), max(xs))
    if name == "path":
        xs = [float(match.group(0)) for match in _NUMBER.finditer(element.get("d") or "")]
        xs = [value for value in xs if math.isfinite(value)]
        if not xs:
            return None
        # Rough path bounds from numeric tokens (same approach as renderer ink).
        return (min(xs), max(xs))
    return None


def _attr_float(element: ET.Element, name: str, default: float | None) -> float | None:
    raw = element.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = float(raw)
    except ValueError:
        return default
    if not math.isfinite(value):
        return default
    return value


def _polygon_xs(points: str) -> list[float]:
    tokens = _NUMBER.findall(points)
    values: list[float] = []
    for index in range(0, len(tokens) - 1, 2):
        try:
            x = float(tokens[index])
        except ValueError:
            continue
        if math.isfinite(x):
            values.append(x)
    return values
