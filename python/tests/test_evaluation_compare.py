"""Fidelity identity-versus-regression evaluation records."""

from __future__ import annotations

from pathlib import Path

import numpy as np

from motif_server.evaluation.engine import run_fidelity_check
from motif_server.persistence.evaluations import get_evaluation


def _blank(h: int = 32, w: int = 32) -> np.ndarray:
    return np.zeros((h, w, 4), dtype=np.uint8)


def _opaque_rect(
    h: int,
    w: int,
    *,
    y0: int,
    y1: int,
    x0: int,
    x1: int,
) -> np.ndarray:
    image = _blank(h, w)
    image[y0:y1, x0:x1, :] = (20, 40, 60, 255)
    return image


def _large_silhouette_pair() -> tuple[np.ndarray, np.ndarray]:
    left = _opaque_rect(32, 32, y0=2, y1=30, x0=2, x1=30)
    right = _blank(32, 32)
    right[8:12, 8:12] = (200, 10, 10, 255)
    return left, right


def test_regression_fidelity_fails_on_large_silhouette_change(tmp_path: Path) -> None:
    left, right = _large_silhouette_pair()
    record = run_fidelity_check(
        tmp_path,
        subject_id="design/mark",
        left=left,
        right=right,
        purpose="regression",
        alignment="pixel",
        background="transparent",
        renderer="test",
    )
    assert record["area"] == "fidelity"
    assert record["purpose"] == "regression"
    assert record["gate"] is False
    assert "iou=" in record["summary"]
    assert "hausdorff=" in record["summary"]
    stored = get_evaluation(tmp_path, record["id"])
    assert stored is not None
    assert stored["gate"] is False
    assert stored["purpose"] == "regression"


def test_identity_fidelity_passes_while_recording_metric_change(
    tmp_path: Path,
) -> None:
    left, right = _large_silhouette_pair()
    record = run_fidelity_check(
        tmp_path,
        subject_id="design/mark",
        left=left,
        right=right,
        purpose="identity",
        alignment="pixel",
        background="transparent",
        renderer="test",
    )
    assert record["area"] == "fidelity"
    assert record["purpose"] == "identity"
    assert record["gate"] is True
    assert "iou=" in record["summary"]
    assert "hausdorff=" in record["summary"]
    # Same large change as regression: summary still records the metric move.
    iou_value = float(record["summary"].split(";")[0].split("=", 1)[1])
    hausdorff_value = float(
        record["summary"].split(";")[1].strip().split("=", 1)[1]
    )
    assert iou_value < 0.9
    assert hausdorff_value > 2.0
    stored = get_evaluation(tmp_path, record["id"])
    assert stored is not None
    assert stored["gate"] is True
    assert stored["purpose"] == "identity"
