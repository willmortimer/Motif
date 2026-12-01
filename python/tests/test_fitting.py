"""Primitive fitting recovery against fixtures/reconstruction.

Tolerances (documented in motif_server.fitting.models):
- circle radius within 2% (CIRCLE_RADIUS_TOLERANCE)
- sector count exact (SECTOR_COUNT_TOLERANCE == 0)
- noisy fixture → ≥2 candidates and never certainty ``exact``
"""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
import pytest

from motif_server.fitting.models import CIRCLE_RADIUS_TOLERANCE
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


def test_circle_radius_within_two_percent(tmp_path: Path) -> None:
    truth = _load_truth("circle.truth.json")
    bgra = _load_bgra("circle.png")
    report = fit_bgra(bgra)
    circle = _best_of_kind(report, "circle")
    assert circle is not None, f"no circle candidate in {[c.kind for c in report.candidates]}"
    expected = float(truth["radius"])
    recovered = float(circle.parameters["radius"])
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


def test_noisy_returns_multiple_candidates_not_exact(tmp_path: Path) -> None:
    bgra = _load_bgra("sectors6_noisy.png")
    report = fit_bgra(bgra, force_multi_candidate=True)
    assert len(report.candidates) >= 2
    assert all(c.certainty != "exact" for c in report.candidates)

    project = tmp_path / "project"
    project.mkdir()
    result = trace_local_file(
        project,
        _FIXTURES / "sectors6_noisy.png",
        strategy="regularized",
        force_multi_candidate=True,
    )
    assert result.report is not None
    assert len(result.report.candidates) >= 2
    assert all(c.certainty != "exact" for c in result.report.candidates)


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
