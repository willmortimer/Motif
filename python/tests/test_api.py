"""Loopback API tests. They use TestClient and do not bind a public interface."""

from __future__ import annotations

import asyncio
import base64
import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from motif_server.api.app import create_app
from motif_server.api.host import BindHostError
from motif_server.api.runner import (
    JobRunner,
    _python_child_argv,
    accept_child_stdout,
    accept_node_stdout,
)
from motif_server.contracts.canonical import canonical_json
from motif_server.contracts.models import OperationRequest
from motif_server.persistence.artifacts import read_object_bytes
from motif_server.persistence.jobs import claim_next_job, get_job, insert_job, request_cancel
from motif_server.persistence.jsonutil import sha256_hex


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
        body = health.json()
        assert body["ok"] is True
        assert body["projectRoot"] == str(tmp_path.resolve())
        assert body["protocolVersion"] == 1
        assert isinstance(body["runtimeVersion"], str) and body["runtimeVersion"]
        assert isinstance(body["instanceId"], str) and body["instanceId"]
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
        assert "/api/v1/artifacts/{sha256}" in paths


def test_artifact_route_rejects_non_hex_sha256(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.get("/api/v1/artifacts/not-a-valid-sha256-digest")
        assert response.status_code == 400
        body = response.json()
        assert body["code"] == "invalid_request"
        assert "hex" in body["error"].lower()


def test_list_evaluations_by_subject_id(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    engineering = {
        "schemaVersion": 1,
        "id": "eval-eng",
        "subjectId": "revision:abc",
        "area": "engineering",
        "gate": True,
        "summary": "geometry ok",
    }
    perceptual = {
        "schemaVersion": 1,
        "id": "eval-perc",
        "subjectId": "revision:abc",
        "area": "perceptual",
        "gate": False,
        "summary": "contrast ok",
    }
    other = {
        "schemaVersion": 1,
        "id": "eval-other",
        "subjectId": "revision:def",
        "area": "creative",
        "gate": False,
        "summary": "other subject",
    }
    with TestClient(app) as client:
        for record in (engineering, perceptual, other):
            created = client.post("/api/v1/evaluations", json=record)
            assert created.status_code == 201
        listed = client.get("/api/v1/evaluations", params={"subjectId": "revision:abc"})
        assert listed.status_code == 200
        body = listed.json()
        assert isinstance(body, list)
        assert [entry["id"] for entry in body] == ["eval-eng", "eval-perc"]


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
    server_root.mkdir()
    app = create_app(project_root=server_root, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/projects/migrate",
            json={"projectRoot": str(server_root)},
        )
    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True
    assert body["receipt"]["indexPresent"] is False
    assert body["receipt"]["imported"] == 0
    assert (server_root / ".motif" / "cache" / "migration-receipt.json").is_file()


def test_staged_node_publish_matches_receipt_hash(tmp_path: Path) -> None:
    payload = b"<svg id='staged'/>"
    digest = sha256_hex(payload)
    job_id, request = _claimed_request(tmp_path, "design.render")
    state = accept_node_stdout(tmp_path, job_id, request, _node_stdout(payload, digest))
    assert state == "succeeded"
    assert read_object_bytes(tmp_path, digest) == payload
    stored = get_job(tmp_path, job_id)
    assert stored is not None
    assert stored["state"] == "succeeded"
    receipt = stored["receipt"]
    assert isinstance(receipt, dict)
    output = receipt["outputs"][0]
    assert output["sha256"] == digest
    assert output["bytes"] == len(payload)
    assert "base64" not in json.dumps(receipt)


def test_staged_hash_mismatch_is_not_published(tmp_path: Path) -> None:
    payload = b"staged-bytes"
    digest = sha256_hex(payload)
    wrong = "ab" * 32
    job_id, request = _claimed_request(tmp_path, "design.render")
    state = accept_node_stdout(tmp_path, job_id, request, _node_stdout(payload, wrong))
    assert state == "failed"
    stored = get_job(tmp_path, job_id)
    assert stored is not None
    assert stored["state"] == "failed"
    assert stored["errorCode"] == "hash_mismatch"
    assert stored["receipt"] is None
    assert read_object_bytes(tmp_path, digest) is None
    assert read_object_bytes(tmp_path, wrong) is None


def test_cancel_requested_render_is_not_published(tmp_path: Path) -> None:
    payload = b"not-published"
    digest = sha256_hex(payload)
    job_id, request = _claimed_request(tmp_path, "design.render")
    running = request_cancel(tmp_path, job_id)
    assert running["state"] == "running"
    state = accept_node_stdout(tmp_path, job_id, request, _node_stdout(payload, digest))
    assert state == "cancelled"
    stored = get_job(tmp_path, job_id)
    assert stored is not None
    assert stored["state"] == "cancelled"
    assert stored["receipt"] is None
    assert read_object_bytes(tmp_path, digest) is None


def test_child_staged_publish_matches_receipt_hash(tmp_path: Path) -> None:
    payload = b'{"stage":"publish"}'
    digest = sha256_hex(payload)
    job_id, request = _claimed_request(tmp_path, "study.generate")
    state = accept_child_stdout(
        tmp_path,
        job_id,
        request,
        _child_stdout(payload, digest, "study.generate"),
        "study_failed",
    )
    assert state == "succeeded"
    assert read_object_bytes(tmp_path, digest) == payload
    stored = get_job(tmp_path, job_id)
    assert stored is not None
    receipt = stored["receipt"]
    assert isinstance(receipt, dict)
    assert receipt["outputs"][0]["sha256"] == digest
    assert receipt["requestHash"] == sha256_hex(canonical_json(request))


def test_cancelled_child_does_not_finish_succeeded(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    script = tmp_path / "sleep_child.py"
    script.write_text("import time\ntime.sleep(30)\n", encoding="utf-8")
    monkeypatch.setenv("MOTIF_JOB_CHILD", str(script))
    job = insert_job(tmp_path, OperationRequest.model_validate(_operation("reference.segment")))

    async def body() -> None:
        runner = JobRunner(tmp_path, workers=1)
        await runner.start()
        try:
            assert await _wait_states(tmp_path, job["id"], {"running"}) == "running"
            request_cancel(tmp_path, job["id"])
            state = await _wait_states(tmp_path, job["id"], {"cancelled", "succeeded", "failed"})
            assert state == "cancelled"
            stored = get_job(tmp_path, job["id"])
            assert stored is not None
            assert stored["state"] == "cancelled"
            assert stored["receipt"] is None
            assert not (tmp_path / ".motif" / "objects").exists()
        finally:
            await runner.stop()

    asyncio.run(body())


def test_job_child_url_is_rejected_before_path(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MOTIF_JOB_CHILD", "https://example.com/child.py")
    assert _python_child_argv() is None


def _claimed_request(tmp_path: Path, operation: str) -> tuple[str, dict[str, object]]:
    job = insert_job(tmp_path, OperationRequest.model_validate(_operation(operation)))
    claimed = claim_next_job(tmp_path)
    assert claimed is not None
    assert claimed["id"] == job["id"]
    request = claimed["request"]
    assert isinstance(request, dict)
    return str(job["id"]), request


def _node_stdout(payload: bytes, digest: str) -> bytes:
    body = {
        "ok": True,
        "operation": "design.render",
        "implementation": "node:@motif/renderer",
        "timingsMs": {"render": 3},
        "diagnostics": ["artifact svg 8 8"],
        "outputs": [
            {
                "id": f"out-svg-{digest[:8]}",
                "sha256": digest,
                "mediaType": "image/svg+xml",
                "bytes": len(payload),
                "base64": base64.b64encode(payload).decode("ascii"),
            }
        ],
    }
    return json.dumps(body).encode("utf-8")


def _child_stdout(payload: bytes, digest: str, operation: str) -> bytes:
    ref = {
        "schemaVersion": 1,
        "id": "study-record",
        "sha256": digest,
        "mediaType": "application/json",
        "bytes": len(payload),
    }
    body = {
        "ok": True,
        "receipt": {
            "schemaVersion": 1,
            "operation": operation,
            "requestHash": "cd" * 32,
            "cache": "uncacheable",
            "inputs": [],
            "outputs": [ref],
            "implementation": "test",
            "timingsMs": {"total": 1},
            "diagnostics": ["study"],
        },
        "staged": [
            {
                "id": ref["id"],
                "sha256": digest,
                "mediaType": "application/json",
                "bytes": len(payload),
                "base64": base64.b64encode(payload).decode("ascii"),
            }
        ],
    }
    return json.dumps(body).encode("utf-8")


async def _wait_states(root: Path, job_id: str, states: set[str], timeout: float = 5.0) -> str:
    deadline = time.monotonic() + timeout
    last = ""
    while time.monotonic() < deadline:
        current = get_job(root, job_id)
        assert current is not None
        last = str(current["state"])
        if last in states:
            return last
        await asyncio.sleep(0.05)
    raise AssertionError(f"timed out waiting for {states}, last state {last}")
