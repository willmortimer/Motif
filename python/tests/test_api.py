"""Loopback API tests. They use TestClient and do not bind a public interface."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from motif_server.api.app import create_app
from motif_server.api.host import BindHostError
from motif_server.persistence.jobs import claim_next_job


def _operation(operation: str = "design.render") -> dict[str, object]:
    return {
        "schemaVersion": 1,
        "projectId": "proj",
        "operation": operation,
        "inputs": [],
        "parameters": {"selector": "mark/primary"},
        "profile": {
            "schemaVersion": 1,
            "id": "preview",
            "width": 32,
            "height": 32,
            "format": "svg",
            "background": None,
            "renderer": "node",
            "rendererVersion": "test",
        },
    }


def test_health_and_openapi(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        health = client.get("/api/v1/health")
        assert health.status_code == 200
        assert health.json() == {"ok": True, "host": "127.0.0.1"}
        spec = client.get("/openapi.json")
        assert spec.status_code == 200
        paths = spec.json()["paths"]
        assert "/api/v1/health" in paths
        assert "/api/v1/operations" in paths
        assert "/api/v1/jobs" in paths
        assert "/api/v1/jobs/{job_id}" in paths
        assert "/api/v1/jobs/{job_id}/events" in paths
        assert "/api/v1/jobs/{job_id}/cancel" in paths
        assert "/api/v1/projects/migrate" in paths


def test_evaluation_round_trip(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    record = {
        "schemaVersion": 1,
        "id": "eval-1",
        "subjectId": "mark",
        "area": "engineering",
        "gate": False,
        "summary": "holds",
    }
    with TestClient(app) as client:
        created = client.post("/api/v1/evaluations", json=record)
        assert created.status_code == 201
        assert created.json()["id"] == "eval-1"
        fetched = client.get("/api/v1/evaluations/eval-1")
        assert fetched.status_code == 200
        assert fetched.json()["summary"] == "holds"
        missing = client.get("/api/v1/evaluations/missing")
        assert missing.status_code == 404


def test_rejects_non_loopback_host(tmp_path: Path) -> None:
    with pytest.raises(BindHostError):
        create_app(project_root=tmp_path, host="0.0.0.0", workers=0)
    with pytest.raises(BindHostError):
        create_app(project_root=tmp_path, host="localhost", workers=0)


def test_create_job_and_cancel_queued_job(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        created = client.post("/api/v1/operations", json=_operation())
        assert created.status_code == 202
        first = created.json()
        assert first["state"] == "queued"
        assert first["operation"] == "design.render"
        second = client.post("/api/v1/operations", json=_operation("reference.segment"))
        assert second.status_code == 202
        second_id = second.json()["id"]
        cancelled = client.post(f"/api/v1/jobs/{first['id']}/cancel")
        assert cancelled.status_code == 200
        assert cancelled.json()["state"] == "cancelled"
        listed = client.get("/api/v1/jobs")
        assert listed.status_code == 200
        body = listed.text.lower()
        assert "base64" not in body
        assert "<svg" not in body
        assert first["id"] in listed.text
    claimed = claim_next_job(tmp_path)
    assert claimed is not None
    assert claimed["id"] == second_id
    assert claimed["operation"] == "reference.segment"


def test_migrate_route_calls_legacy_cache(tmp_path: Path) -> None:
    server_root = tmp_path / "server"
    target = tmp_path / "target"
    server_root.mkdir()
    target.mkdir()
    app = create_app(project_root=server_root, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/projects/migrate",
            json={"projectRoot": str(target)},
        )
    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True
    assert body["receipt"]["indexPresent"] is False
    assert body["receipt"]["imported"] == 0
    assert (target / ".motif" / "cache" / "migration-receipt.json").is_file()
    assert not (server_root / ".motif" / "cache" / "migration-receipt.json").exists()
