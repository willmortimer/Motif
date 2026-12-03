"""Observation generate: explicit selector, stub, and kind dispatch."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
from fastapi.testclient import TestClient

from motif_server.api.app import create_app
from motif_server.optical.design_render import DesignRenderResult

_REVISION = "a" * 64


def _solid_png(width: int, height: int | None = None, *, gray: int = 40) -> bytes:
    h = height if height is not None else width
    bgra = np.zeros((h, width, 4), dtype=np.uint8)
    bgra[:, :, 0] = gray
    bgra[:, :, 1] = gray
    bgra[:, :, 2] = gray
    bgra[:, :, 3] = 255
    ok, encoded = cv2.imencode(".png", bgra)
    assert ok
    return encoded.tobytes()


def _mark_on_white_png(width: int) -> bytes:
    """Opaque dark square on white — yields OpenCV contour points."""
    bgra = np.full((width, width, 4), 255, dtype=np.uint8)
    margin = max(2, width // 4)
    bgra[margin : width - margin, margin : width - margin, 0:3] = 20
    bgra[:, :, 3] = 255
    ok, encoded = cv2.imencode(".png", bgra)
    assert ok
    return encoded.tobytes()


def _render_result(
    png: bytes,
    *,
    construction: dict | None = None,
) -> DesignRenderResult:
    return DesignRenderResult(
        png_bytes=png,
        revision_hash=_REVISION,
        render_identity=None,
        renderer_metadata=("renderer node optical-study",),
        diagnostics=(f"revisionHash {_REVISION}",),
        construction=construction,
    )


def test_bare_selector_is_rejected(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/observations/generate",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "selector": "mark",
                "kind": "artwork",
                "width": 64,
            },
        )
    assert response.status_code == 400
    body = response.json()
    assert body["code"] == "invalid_request"
    assert "design/variant" in body["error"]


def test_stub_observation_returns_observation_result_fields(
    tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.setenv("MOTIF_OBSERVE_STUB", "1")
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/observations/generate",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "selector": "mark/primary",
                "kind": "artwork",
                "width": 64,
            },
        )
    assert response.status_code == 200, response.json()
    body = response.json()
    assert body["ok"] is True
    assert body["schemaVersion"] == 1
    assert body["selector"] == "mark/primary"
    assert body["kind"] == "artwork"
    assert body["width"] == 64
    assert isinstance(body["artifactSha256"], str)
    assert len(body["artifactSha256"]) == 64
    assert isinstance(body["revisionHash"], str)
    assert len(body["revisionHash"]) == 64
    assert isinstance(body["measurements"], list)
    assert len(body["measurements"]) >= 1
    assert body.get("stub") is True
    assert body.get("code") != "observation_render_required"


def test_boundary_difference_unavailable_before_render(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/observations/generate",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "selector": "mark/primary",
                "kind": "boundary-difference",
                "width": 64,
            },
        )
    assert response.status_code == 400
    body = response.json()
    assert body["code"] == "observation_unavailable"
    assert "boundary-difference" in body["error"]


def test_evaluation_board_unavailable_before_render(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/observations/generate",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "selector": "mark/primary",
                "kind": "evaluation-board",
                "width": 64,
            },
        )
    assert response.status_code == 400
    body = response.json()
    assert body["code"] == "observation_unavailable"
    assert "evaluation-board" in body["error"]


def test_construction_without_graph_is_unavailable(
    tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.delenv("MOTIF_OBSERVE_STUB", raising=False)
    png = _solid_png(32)

    def _fake_render(*_args, **_kwargs):
        return _render_result(png, construction=None)

    monkeypatch.setattr(
        "motif_server.api.observations.design_render",
        _fake_render,
    )
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/observations/generate",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "selector": "mark/primary",
                "kind": "construction",
                "width": 64,
            },
        )
    assert response.status_code == 400
    body = response.json()
    assert body["code"] == "observation_unavailable"
    assert "construction" in body["error"]


def test_artwork_monkeypatch_returns_200(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv("MOTIF_OBSERVE_STUB", raising=False)
    png = _solid_png(32)

    def _fake_render(*_args, **_kwargs):
        return _render_result(png)

    monkeypatch.setattr(
        "motif_server.api.observations.design_render",
        _fake_render,
    )
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/observations/generate",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "selector": "mark/primary",
                "kind": "artwork",
                "width": 32,
            },
        )
    assert response.status_code == 200, response.json()
    body = response.json()
    assert body["ok"] is True
    assert body["kind"] == "artwork"
    assert body["revisionHash"] == _REVISION
    assert isinstance(body["artifactSha256"], str)
    assert len(body["artifactSha256"]) == 64


def test_actual_size_width_mismatch_unavailable(
    tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.delenv("MOTIF_OBSERVE_STUB", raising=False)
    # Rendered 16px wide while request asks for 64.
    png = _solid_png(16)

    def _fake_render(*_args, **_kwargs):
        return _render_result(png)

    monkeypatch.setattr(
        "motif_server.api.observations.design_render",
        _fake_render,
    )
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/observations/generate",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "selector": "mark/primary",
                "kind": "actual-size",
                "width": 64,
            },
        )
    assert response.status_code == 400
    body = response.json()
    assert body["code"] == "observation_unavailable"
    assert "16" in body["error"]
    assert "64" in body["error"]


def test_contours_publishes_non_artwork_bytes(
    tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.delenv("MOTIF_OBSERVE_STUB", raising=False)
    artwork = _mark_on_white_png(48)
    published: dict[str, bytes] = {}

    def _fake_render(*_args, **_kwargs):
        return _render_result(artwork)

    def _capture_publish(project_root, data: bytes):
        from motif_server.persistence.artifacts import publish_object as real

        published["bytes"] = data
        return real(project_root, data)

    monkeypatch.setattr(
        "motif_server.api.observations.design_render",
        _fake_render,
    )
    monkeypatch.setattr(
        "motif_server.api.observations.publish_object",
        _capture_publish,
    )
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/observations/generate",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "selector": "mark/primary",
                "kind": "contours",
                "width": 48,
            },
        )
    assert response.status_code == 200, response.json()
    body = response.json()
    assert body["ok"] is True
    assert body["kind"] == "contours"
    assert "bytes" in published
    assert published["bytes"] != artwork


def test_contours_png_light_background_dark_stroke() -> None:
    """Contour drawing uses a light canvas and dark polylines (visible boundary)."""
    from motif_server.api.observations import _contours_png

    artwork = _mark_on_white_png(48)
    contour_png = _contours_png(artwork)
    assert contour_png != artwork

    array = np.frombuffer(contour_png, dtype=np.uint8)
    decoded = cv2.imdecode(array, cv2.IMREAD_UNCHANGED)
    assert decoded is not None
    assert decoded.ndim == 3 and decoded.shape[2] == 4
    # BGRA: sample a corner (background) and a darker ink pixel (stroke).
    bg = decoded[0, 0, 0:3].astype(np.int16)
    assert int(np.min(bg)) >= 200
    # Antialiased strokes blend the dark ink into the light canvas.
    dark = decoded[:, :, 0:3].min(axis=2)
    darkest = int(dark.min())
    assert darkest <= 80
    assert int(np.min(bg)) - darkest >= 100


def test_contours_observation_measures_artwork_source(
    tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.delenv("MOTIF_OBSERVE_STUB", raising=False)
    artwork = _mark_on_white_png(48)
    published: list[tuple[bytes, str]] = []

    def _fake_render(*_args, **_kwargs):
        return _render_result(artwork)

    def _capture_publish(project_root, data: bytes):
        from motif_server.persistence.artifacts import publish_object as real

        result = real(project_root, data)
        published.append((data, result.sha256))
        return result

    monkeypatch.setattr(
        "motif_server.api.observations.design_render",
        _fake_render,
    )
    monkeypatch.setattr(
        "motif_server.api.observations.publish_object",
        _capture_publish,
    )
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/observations/generate",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "selector": "mark/primary",
                "kind": "contours",
                "width": 48,
            },
        )
    assert response.status_code == 200, response.json()
    body = response.json()
    assert body["ok"] is True
    assert body["kind"] == "contours"
    assert len(published) >= 2
    artwork_sha = published[0][1]
    contour_sha = published[1][1]
    assert published[0][0] == artwork
    assert published[1][0] != artwork
    assert body["artifactSha256"] == contour_sha
    assert body["sourceArtifactSha256"] == artwork_sha
    assert body["artifactSha256"] != body["sourceArtifactSha256"]
    assert isinstance(body["measurements"], list)
    assert len(body["measurements"]) >= 1


def test_construction_legend_measures_artwork_source(
    tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.delenv("MOTIF_OBSERVE_STUB", raising=False)
    artwork = _solid_png(32)
    graph = {
        "schemaVersion": 1,
        "nodes": [{"id": "root", "kind": "group", "parameters": {}, "children": []}],
        "relationships": [],
    }
    published: list[tuple[bytes, str]] = []

    def _fake_render(*_args, **_kwargs):
        return _render_result(artwork, construction=graph)

    def _capture_publish(project_root, data: bytes):
        from motif_server.persistence.artifacts import publish_object as real

        result = real(project_root, data)
        published.append((data, result.sha256))
        return result

    monkeypatch.setattr(
        "motif_server.api.observations.design_render",
        _fake_render,
    )
    monkeypatch.setattr(
        "motif_server.api.observations.publish_object",
        _capture_publish,
    )
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/observations/generate",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "selector": "mark/primary",
                "kind": "construction",
                "width": 64,
            },
        )
    assert response.status_code == 200, response.json()
    body = response.json()
    assert body["ok"] is True
    assert body["kind"] == "construction"
    assert len(published) >= 2
    artwork_sha = published[0][1]
    legend_sha = published[1][1]
    assert body["artifactSha256"] == legend_sha
    assert body["sourceArtifactSha256"] == artwork_sha
    assert body["artifactSha256"] != body["sourceArtifactSha256"]


def test_actual_size_reports_height_on_match(
    tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.delenv("MOTIF_OBSERVE_STUB", raising=False)
    png = _solid_png(64, 40)

    def _fake_render(*_args, **_kwargs):
        return _render_result(png)

    monkeypatch.setattr(
        "motif_server.api.observations.design_render",
        _fake_render,
    )
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/observations/generate",
            json={
                "schemaVersion": 1,
                "projectRoot": str(tmp_path),
                "selector": "mark/primary",
                "kind": "actual-size",
                "width": 64,
            },
        )
    assert response.status_code == 200, response.json()
    body = response.json()
    assert body["ok"] is True
    assert body["kind"] == "actual-size"
    assert body["width"] == 64
    assert body["height"] == 40
    assert "sourceArtifactSha256" not in body
