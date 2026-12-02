"""Observation generate: explicit selector + stub PNG ObservationResult."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from motif_server.api.app import create_app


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
