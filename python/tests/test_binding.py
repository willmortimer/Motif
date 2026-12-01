"""Project allowlist, loopback session, cancel, and idempotent publication."""

from __future__ import annotations

import asyncio
from pathlib import Path

from fastapi.testclient import TestClient

from motif_server.api.app import create_app
from motif_server.api.binding import MAX_BODY_BYTES
from motif_server.api.runner import JobRunner, _ProcessResult
from motif_server.contracts.models import OperationRequest
from motif_server.persistence.artifacts import publish_object
from motif_server.persistence.jobs import claim_next_job, get_job, insert_job, list_jobs, request_cancel


def _operation(project_root: str | None = None) -> dict[str, object]:
    parameters: dict[str, object] = {"selector": "mark/primary"}
    if project_root is not None:
        parameters["projectRoot"] = project_root
    return {
        "schemaVersion": 1,
        "projectId": "proj",
        "operation": "design.render",
        "inputs": [],
        "parameters": parameters,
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


def test_foreign_project_root_does_not_load_a_design(tmp_path: Path) -> None:
    registered = tmp_path / "proj"
    foreign = tmp_path / "proj-evil"
    registered.mkdir()
    foreign.mkdir()
    (foreign / "designs").mkdir()
    (foreign / "designs" / "mark.design.ts").write_text("export default {}\n", encoding="utf-8")
    app = create_app(project_root=registered, workers=0)
    with TestClient(app) as client:
        response = client.post("/api/v1/operations", json=_operation(str(foreign)))
    assert response.status_code == 403
    assert response.json()["code"] == "project_forbidden"
    assert not (foreign / ".motif").exists()
    assert list_jobs(registered) == []


def test_publish_object_twice_returns_the_same_digest(tmp_path: Path) -> None:
    payload = b"<svg xmlns='http://www.w3.org/2000/svg'/>"
    first = publish_object(tmp_path, payload)
    second = publish_object(tmp_path, payload)
    assert first.sha256 == second.sha256
    assert first.byte_size == second.byte_size


def test_cancelled_job_cannot_finish_succeeded(tmp_path: Path) -> None:
    inserted = insert_job(tmp_path, OperationRequest.model_validate(_operation()))
    claimed = claim_next_job(tmp_path)
    assert claimed is not None
    job_id = str(claimed["id"])
    assert job_id == inserted["id"]
    request_cancel(tmp_path, job_id)
    runner = JobRunner(tmp_path, workers=0)
    outcome = _ProcessResult(
        returncode=0,
        stdout=b'{"ok":true}',
        stderr=b"",
        killed=False,
        timed_out=False,
    )
    asyncio.run(
        runner._finish_process(
            job_id,
            claimed["request"],
            outcome,
            failure_code="render_failed",
            kind="node",
        )
    )
    stored = get_job(tmp_path, job_id)
    assert stored is not None
    assert stored["state"] == "cancelled"
    assert stored["receipt"] is None


def test_killed_child_does_not_leave_a_successful_receipt(tmp_path: Path) -> None:
    insert_job(tmp_path, OperationRequest.model_validate(_operation()))
    claimed = claim_next_job(tmp_path)
    assert claimed is not None
    job_id = str(claimed["id"])
    runner = JobRunner(tmp_path, workers=0)
    outcome = _ProcessResult(
        returncode=None,
        stdout=b'{"ok":true}',
        stderr=b"",
        killed=True,
        timed_out=False,
    )
    asyncio.run(
        runner._finish_process(
            job_id,
            claimed["request"],
            outcome,
            failure_code="render_failed",
            kind="child",
        )
    )
    stored = get_job(tmp_path, job_id)
    assert stored is not None
    assert stored["state"] == "cancelled"
    assert stored["receipt"] is None


def test_non_loopback_host_is_rejected(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    with TestClient(app) as client:
        response = client.get("/api/v1/health", headers={"host": "203.0.113.5"})
    assert response.status_code == 403
    assert response.json()["code"] == "host_forbidden"


def test_body_over_one_mebibyte_is_rejected(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    payload = b'{"padding":"' + (b"a" * (MAX_BODY_BYTES + 1)) + b'"}'
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/operations",
            content=payload,
            headers={"content-type": "application/json"},
        )
    assert response.status_code == 413
    assert response.json()["code"] == "body_too_large"


def test_mutation_requires_session_token(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    body = {
        "candidateId": "candidate",
        "destination": "designs/adopted.design.ts",
    }
    with TestClient(app) as client:
        missing = client.post("/api/v1/studies/missing/adopt", json=body)
        assert missing.status_code == 401
        assert missing.json()["code"] == "unauthorized"
        present = client.post(
            "/api/v1/studies/missing/adopt",
            json=body,
            headers={"x-motif-session": app.state.session_token},
        )
    assert present.status_code != 401
