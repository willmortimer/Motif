"""HTTP artifact comparison: stored PNGs, no nested pixel arrays in the body."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
from fastapi.testclient import TestClient

from motif_server.api.app import create_app
from motif_server.persistence.artifacts import publish_object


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
    rgb: tuple[int, int, int] = (20, 40, 60),
) -> np.ndarray:
    image = _blank(h, w)
    image[y0:y1, x0:x1, 0] = rgb[0]
    image[y0:y1, x0:x1, 1] = rgb[1]
    image[y0:y1, x0:x1, 2] = rgb[2]
    image[y0:y1, x0:x1, 3] = 255
    return image


def _publish_rgba_png(project_root: Path, rgba: np.ndarray) -> str:
    bgra = cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA)
    ok, encoded = cv2.imencode(".png", bgra)
    assert ok
    published = publish_object(project_root, encoded.tobytes())
    return published.sha256


def test_identical_stored_pngs_compare_with_iou_1(tmp_path: Path) -> None:
    rgba = _opaque_rect(32, 32, y0=4, y1=28, x0=4, x1=28)
    left_id = _publish_rgba_png(tmp_path, rgba)
    right_id = _publish_rgba_png(tmp_path, rgba.copy())
    assert left_id == right_id

    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        payload = {
            "schemaVersion": 1,
            "projectRoot": str(tmp_path),
            "leftArtifactId": left_id,
            "rightArtifactId": right_id,
            "purpose": "regression",
            "alignment": "canvas",
            "background": "transparent",
            "resolution": 32,
        }
        # HTTP body names artifact ids only — no nested HxWx4 pixel arrays.
        assert "left" not in payload
        assert "right" not in payload
        response = client.post("/api/v1/compare/artifacts", json=payload)
        assert response.status_code == 200, response.json()
        body = response.json()
        assert body["ok"] is True
        assert body["metrics"]["iou"] == 1.0
        assert body["metrics"]["ssim"] == 1.0
        assert body["failed"] is False
        assert body["boardArtifactId"] is None
        assert not isinstance(body.get("left"), list)
        assert not isinstance(body.get("right"), list)


def test_identity_purpose_does_not_fail_when_notch_exists(tmp_path: Path) -> None:
    left = _opaque_rect(32, 32, y0=8, y1=24, x0=8, x1=24)
    right = left.copy()
    right[8, 16, 3] = 0  # one-pixel alpha notch
    left_id = _publish_rgba_png(tmp_path, left)
    right_id = _publish_rgba_png(tmp_path, right)

    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/compare/artifacts",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "leftArtifactId": left_id,
                "rightArtifactId": right_id,
                "purpose": "identity",
                "alignment": "canvas",
                "background": "transparent",
                "resolution": 32,
            },
        )
        assert response.status_code == 200, response.json()
        body = response.json()
        assert body["purpose"] == "identity"
        assert body["failed"] is False
        assert body["metrics"]["iou"] < 1.0
        assert body["metrics"]["alphaDifference"] > 0.0


def test_reference_fidelity_failed_is_false(tmp_path: Path) -> None:
    left = _opaque_rect(32, 32, y0=2, y1=30, x0=2, x1=30)
    right = _blank(32, 32)
    right[8:12, 8:12] = (200, 10, 10, 255)
    left_id = _publish_rgba_png(tmp_path, left)
    right_id = _publish_rgba_png(tmp_path, right)

    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/compare/artifacts",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "leftArtifactId": left_id,
                "rightArtifactId": right_id,
                "purpose": "reference-fidelity",
                "alignment": "canvas",
                "background": "transparent",
                "resolution": 32,
            },
        )
        assert response.status_code == 200, response.json()
        body = response.json()
        assert body["purpose"] == "reference-fidelity"
        assert body["failed"] is False
        assert body["metrics"]["iou"] < 0.9
        assert body["boardArtifactId"] is None
