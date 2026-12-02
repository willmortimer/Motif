"""Segment fit by stored reference id, without a nested point array."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
from fastapi.testclient import TestClient

from motif_server.api.app import create_app
from motif_server.persistence.references import register_reference


def _disk_png() -> bytes:
    image = np.zeros((96, 96, 4), dtype=np.uint8)
    cv2.circle(image, (48, 48), 30, (20, 40, 80, 255), thickness=-1)
    bgra = cv2.cvtColor(image, cv2.COLOR_RGBA2BGRA)
    ok, encoded = cv2.imencode(".png", bgra)
    assert ok
    return encoded.tobytes()


def test_segment_fit_by_reference_id_omits_points(tmp_path: Path) -> None:
    register_reference(
        tmp_path,
        id="mark",
        data=_disk_png(),
        media_type="image/png",
        role="symbol",
        importance="primary",
    )
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/segment-fit",
            json={
                "projectRoot": str(tmp_path),
                "referenceId": "mark",
                "contourId": "c1",
            },
        )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["operation"] == "reference.segment-fit"
    assert body["contourId"] == "c1"
    assert "points" not in body
    assert len(body["spans"]) >= 1
