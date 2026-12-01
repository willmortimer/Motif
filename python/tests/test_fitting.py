"""Primitive and composition fitting recovery.

Tolerances (documented in motif_server.fitting.models):
- circle radius within 2% (CIRCLE_RADIUS_TOLERANCE)
- sector count exact (SECTOR_COUNT_TOLERANCE == 0)
- concentric centers share one parameter within CONCENTRIC_CENTER_TOLERANCE
- no synthetic fit-raster-fallback candidates
"""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
import pytest

from motif_server.fitting.models import (
    CIRCLE_RADIUS_TOLERANCE,
    CONCENTRIC_CENTER_TOLERANCE,
    selection_loss,
)
from motif_server.fitting.pipeline import fit_bgra
from motif_server.references.errors import ReferenceError
from motif_server.references.trace import trace_local_file
from motif_server.vectorize.faithful import trace_faithful

_REPO = Path(__file__).resolve().parents[2]
_FIXTURES = _REPO / "fixtures" / "reconstruction"


def _load_truth(name: str) -> dict:
    return json.loads((_FIXTURES / name).read_text(encoding="utf-8"))


def _load_bgra(name: str) -> np.ndarray:
    data = np.frombuffer((_FIXTURES / name).read_bytes(), dtype=np.uint8)
    decoded = cv2.imdecode(data, cv2.IMREAD_UNCHANGED)
    assert decoded is not None
    if decoded.ndim == 2:
        bgr = cv2.cvtColor(decoded, cv2.COLOR_GRAY2BGR)
        alpha = np.full(bgr.shape[:2], 255, dtype=np.uint8)
        return np.dstack([bgr, alpha])
    if decoded.shape[2] == 3:
        alpha = np.full(decoded.shape[:2], 255, dtype=np.uint8)
        return np.dstack([decoded, alpha])
    return decoded


def _best_of_kind(report, kind: str):
    matches = [c for c in report.candidates if c.kind == kind]
    if not matches:
        return None
    return max(matches, key=lambda c: c.confidence)


def _monochrome_ring(size: int = 128) -> np.ndarray:
    """Black ring on opaque white — outer disk with a white hole."""
    image = np.full((size, size, 4), 255, dtype=np.uint8)
    center = (size // 2, size // 2)
    cv2.circle(image, center, size // 3, (0, 0, 0, 255), thickness=-1)
    cv2.circle(image, center, size // 6, (255, 255, 255, 255), thickness=-1)
    return image


def _solid_rectangle(size: int = 128) -> np.ndarray:
    image = np.full((size, size, 4), 255, dtype=np.uint8)
    image[32:96, 24:104] = (0, 0, 0, 255)
    return image


def _noisy_blob(size: int = 96, seed: int = 7) -> np.ndarray:
    rng = np.random.default_rng(seed)
    image = np.full((size, size, 4), 255, dtype=np.uint8)
    yy, xx = np.ogrid[:size, :size]
    cx = cy = size // 2
    mask = (xx - cx) ** 2 + (yy - cy) ** 2 <= (size // 3) ** 2
    noise = rng.integers(0, 40, size=(size, size), dtype=np.int16)
    blob = np.clip(20 + noise, 0, 255).astype(np.uint8)
    for c in range(3):
        channel = image[:, :, c]
        channel[mask] = blob[mask]
        image[:, :, c] = channel
    image[:, :, 3] = 255
    return image


def test_circle_radius_within_two_percent(tmp_path: Path) -> None:
    truth = _load_truth("circle.truth.json")
    bgra = _load_bgra("circle.png")
    report = fit_bgra(bgra)
    circle = _best_of_kind(report, "circle")
    composition = _best_of_kind(report, "composition")
    recovered = None
    if circle is not None:
        recovered = float(circle.parameters["radius"])
    elif composition is not None:
        prims = composition.parameters.get("primitives", [])
        outers = [p for p in prims if p.get("role") == "outer"]
        assert outers, "composition has no outer primitive"
        recovered = float(outers[0]["radius"])
    assert recovered is not None, f"no circle in {[c.kind for c in report.candidates]}"
    expected = float(truth["radius"])
    assert abs(recovered - expected) / expected <= CIRCLE_RADIUS_TOLERANCE

    # Operation path also recovers geometry without embedding image bytes.
    project = tmp_path / "project"
    project.mkdir()
    result = trace_local_file(project, _FIXTURES / "circle.png", strategy="regularized")
    assert result.geometry is not None
    assert result.geometry["schemaVersion"] == 1
    receipt_json = result.receipt.model_dump_json()
    assert "base64" not in receipt_json.lower()
    assert (_FIXTURES / "circle.png").read_bytes().hex() not in receipt_json


def test_sector_count_exact(tmp_path: Path) -> None:
    truth = _load_truth("sectors6.truth.json")
    bgra = _load_bgra("sectors6.png")
    report = fit_bgra(bgra)
    sectors = _best_of_kind(report, "sectors")
    assert sectors is not None, f"no sectors candidate in {[c.kind for c in report.candidates]}"
    assert int(sectors.parameters["sectorCount"]) == int(truth["sectorCount"])

    project = tmp_path / "project"
    project.mkdir()
    result = trace_local_file(project, _FIXTURES / "sectors6.png", strategy="regularized")
    assert result.report is not None
    best_sectors = _best_of_kind(result.report, "sectors")
    assert best_sectors is not None
    assert int(best_sectors.parameters["sectorCount"]) == 6


def test_noisy_does_not_invent_raster_fallback(tmp_path: Path) -> None:
    """One defensible hypothesis is enough; no synthetic fit-raster-fallback."""
    bgra = _load_bgra("sectors6_noisy.png")
    report = fit_bgra(bgra, force_multi_candidate=True)
    assert all(c.id != "fit-raster-fallback" for c in report.candidates)
    assert all(c.kind != "raster" for c in report.candidates)
    assert report.selectionLoss is not None or len(report.candidates) == 0
    if report.candidates:
        assert "selectionLoss" in report.as_dict()

    project = tmp_path / "project"
    project.mkdir()
    result = trace_local_file(
        project,
        _FIXTURES / "sectors6_noisy.png",
        strategy="regularized",
        force_multi_candidate=True,
    )
    assert result.report is not None
    assert all(c.id != "fit-raster-fallback" for c in result.report.candidates)


def test_ring_is_not_a_filled_disk_without_hole() -> None:
    """A synthetic ring must keep a hole — not one filled circle."""
    report = fit_bgra(_monochrome_ring())
    assert report.candidates, "expected at least one fit candidate"
    best = report.best
    assert best is not None
    assert best.kind == "composition", (
        f"ring must not rank a filled disk first; got {best.kind}/{best.id}"
    )
    assert int(best.parameters.get("holeCount", 0)) >= 1
    shell_paths = [
        p for p in best.geometry.get("paths", []) if p.get("fillRule") == "evenodd"
    ]
    assert shell_paths, "ring composition should use evenodd for the hole"

    filled_disks = [
        c for c in report.candidates if c.kind == "circle" and "hole" not in c.id
    ]
    for disk in filled_disks:
        assert best.selectionLoss <= disk.selectionLoss


def test_bars_are_polygons_not_a_seal() -> None:
    """A non-radial mark must not be ranked as a sector seal."""
    truth = _load_truth("bars.truth.json")
    report = fit_bgra(_load_bgra("bars.png"))
    best = report.best
    assert best is not None
    assert best.kind == "composition"
    kinds = [part["kind"] for part in best.parameters.get("primitives", [])]
    assert kinds == truth["primitiveKinds"]
    assert truth["radial"] is False
    sectors = [c for c in report.candidates if c.kind == "sectors"]
    assert sectors
    assert all(c.selectionLoss > best.selectionLoss for c in sectors)


def test_rectangle_and_noisy_blob_have_no_raster_fallback() -> None:
    for image in (_solid_rectangle(), _noisy_blob()):
        report = fit_bgra(image, force_multi_candidate=True)
        ids = [c.id for c in report.candidates]
        assert "fit-raster-fallback" not in ids
        assert all(c.kind != "raster" for c in report.candidates)


def test_concentric_circles_share_center_parameter() -> None:
    report = fit_bgra(_monochrome_ring())
    composition = _best_of_kind(report, "composition")
    assert composition is not None, f"no composition in {[c.kind for c in report.candidates]}"
    prims = composition.parameters.get("primitives", [])
    circles = [p for p in prims if p.get("kind") == "circle"]
    assert len(circles) >= 2, "ring needs outer + hole circles"

    shared = composition.parameters.get("sharedCenter")
    assert shared is not None, "concentric ring should declare sharedCenter"
    for part in circles:
        center = part["center"]
        dist = float(np.hypot(center[0] - shared[0], center[1] - shared[1]))
        assert dist <= CONCENTRIC_CENTER_TOLERANCE

    # Distinct radii still present (annulus, not one disk).
    radii = sorted(float(p["radius"]) for p in circles)
    assert radii[-1] - radii[0] > 5.0


def test_selection_loss_ignores_symmetry_unless_requested() -> None:
    base = selection_loss(0.1, 2.0, 5.0, 0.0, use_symmetry=False)
    with_sym = selection_loss(0.1, 2.0, 5.0, 0.0, use_symmetry=True)
    assert base == selection_loss(0.1, 2.0, 0.0, 0.0, use_symmetry=False)
    assert with_sym > base


def test_missing_reference_uses_stable_error_code(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    with pytest.raises(ReferenceError) as caught:
        trace_local_file(project, tmp_path / "missing.png", strategy="regularized")
    assert caught.value.code == "reference_not_found"


def test_url_reference_rejected_before_path(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    with pytest.raises(ReferenceError) as caught:
        trace_local_file(project, "https://example.com/logo.png", strategy="faithful")
    assert caught.value.code == "invalid_request"


def test_faithful_tracer_unavailable_or_succeeds(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """When vtracer cannot be imported, faithful mode returns tracer_unavailable."""
    import builtins

    real_import = builtins.__import__

    def _fake_import(name, *args, **kwargs):
        if name == "vtracer" or name.startswith("vtracer."):
            raise ImportError("simulated missing vtracer")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", _fake_import)
    with pytest.raises(ReferenceError) as caught:
        trace_faithful(_FIXTURES / "circle.png")
    assert caught.value.code == "tracer_unavailable"
