"""Loopback FastAPI application. SQLite and job orchestration live here."""

from __future__ import annotations

import asyncio
import json
import os
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, ConfigDict

from motif_server.api.adopt import build_adopt_router, reconstruction_error_handler
from motif_server.api.evaluate import build_evaluate_router, evaluation_error_handler
from motif_server.api.evaluations import (
    build_evaluations_router,
    evaluation_not_found_handler,
)
from motif_server.api.host import LOOPBACK_HOST, require_loopback_host
from motif_server.api.binding import (
    MAX_BODY_BYTES,
    host_is_loopback,
    is_mutation,
    new_session_token,
    project_allowlist,
    require_allowed_root,
    session_matches,
)
from motif_server.api.boards import build_boards_router
from motif_server.api.preferences import build_preferences_router
from motif_server.api.qualify import build_qualify_router
from motif_server.api.recipes import build_recipes_router
from motif_server.api.compare import build_compare_router
from motif_server.api.references import build_references_router
from motif_server.api.optical import build_optical_router
from motif_server.api.segment_fit import build_segment_fit_router
from motif_server.api.runner import JobRunner
from motif_server.api.studies import (
    StudyReceiptNotFoundError,
    build_studies_router,
    study_receipt_not_found_handler,
)
from motif_server.contracts.models import OperationRequest
from motif_server.evaluation.errors import EvaluationError
from motif_server.persistence.artifacts import read_object_bytes
from motif_server.persistence.errors import HashMismatchError, PersistenceError
from motif_server.persistence.jsonutil import is_sha256_hex
from motif_server.persistence.evaluations import EvaluationNotFoundError
from motif_server.persistence.jobs import (
    JobNotFoundError,
    get_job,
    insert_job,
    list_job_events,
    list_jobs,
    request_cancel,
)
from motif_server.persistence.layout import resolve_project_root
from motif_server.persistence.legacy import migrate_legacy_cache
from motif_server.reconstruction.errors import ReconstructionError

_TERMINAL = frozenset({"succeeded", "failed", "cancelled"})


class MigrateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str | None = None


def _artifact_media_type(data: bytes) -> str:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    stripped = data.lstrip()
    if stripped.startswith(b"<svg") or stripped.startswith(b"<?xml"):
        return "image/svg+xml"
    return "application/octet-stream"


def create_app(
    *,
    project_root: Path | str,
    host: str = LOOPBACK_HOST,
    workers: int = 2,
) -> FastAPI:
    """Build the API. ``host`` must be 127.0.0.1. Workers default to a pool of 2."""
    require_loopback_host(host)
    root = resolve_project_root(project_root)
    allowlist = project_allowlist(root)
    runner = JobRunner(root, workers=workers, allowlist=allowlist)
    app = FastAPI(title="Motif", version="0.0.0", lifespan=_lifespan(runner))
    app.state.project_root = root
    app.state.allowlist = allowlist
    app.state.session_token = new_session_token()
    app.state.bind_host = LOOPBACK_HOST
    app.state.runner = runner
    app.state.instance_id = str(uuid.uuid4())

    @app.middleware("http")
    async def binding_guard(request: Request, call_next):
        if not host_is_loopback(request.headers.get("host", "")):
            return JSONResponse(
                status_code=403,
                content={"error": "host must be loopback", "code": "host_forbidden"},
            )
        raw_length = request.headers.get("content-length")
        if raw_length is not None:
            try:
                length = int(raw_length)
            except ValueError:
                length = MAX_BODY_BYTES + 1
            if length > MAX_BODY_BYTES:
                return JSONResponse(
                    status_code=413,
                    content={
                        "error": "request body exceeds 1 MiB",
                        "code": "body_too_large",
                    },
                )
        if is_mutation(request.method, request.url.path) and not session_matches(
            request.headers.get("x-motif-session"),
            request.app.state.session_token,
        ):
            return JSONResponse(
                status_code=401,
                content={
                    "error": "mutation requires a loopback session token",
                    "code": "unauthorized",
                },
            )
        return await call_next(request)

    @app.exception_handler(JobNotFoundError)
    async def _missing(_request: object, exc: JobNotFoundError) -> JSONResponse:
        return JSONResponse(status_code=404, content={"error": exc.message, "code": exc.code})

    @app.exception_handler(EvaluationNotFoundError)
    async def _missing_evaluation(
        request: object, exc: EvaluationNotFoundError
    ) -> JSONResponse:
        return evaluation_not_found_handler(request, exc)

    @app.exception_handler(StudyReceiptNotFoundError)
    async def _missing_study(
        request: object, exc: StudyReceiptNotFoundError
    ) -> JSONResponse:
        return study_receipt_not_found_handler(request, exc)

    @app.exception_handler(ReconstructionError)
    async def _reconstruction(
        request: object, exc: ReconstructionError
    ) -> JSONResponse:
        return reconstruction_error_handler(request, exc)

    @app.exception_handler(EvaluationError)
    async def _evaluation_error(
        request: object, exc: EvaluationError
    ) -> JSONResponse:
        return evaluation_error_handler(request, exc)

    @app.exception_handler(PersistenceError)
    async def _persistence(_request: object, exc: PersistenceError) -> JSONResponse:
        if exc.code == "project_forbidden":
            status = 403
        elif exc.code == "not_found":
            status = 404
        else:
            status = 400
        return JSONResponse(status_code=status, content={"error": exc.message, "code": exc.code})

    @app.get("/api/v1/health")
    def health() -> dict[str, Any]:
        return {
            "ok": True,
            "projectRoot": str(root),
            "runtimeVersion": os.environ.get("MOTIF_VERSION", "0.4.2"),
            "protocolVersion": 1,
            "instanceId": app.state.instance_id,
        }

    @app.get("/api/v1/artifacts/{sha256}", response_model=None)
    def artifact(sha256: str) -> Response | JSONResponse:
        if not is_sha256_hex(sha256):
            return JSONResponse(
                status_code=400,
                content={
                    "error": "sha256 must be 64 lowercase hex characters",
                    "code": "invalid_request",
                },
            )
        try:
            data = read_object_bytes(root, sha256)
        except HashMismatchError as exc:
            return JSONResponse(
                status_code=400,
                content={"error": exc.message, "code": exc.code},
            )
        if data is None:
            return JSONResponse(
                status_code=404,
                content={"error": "artifact was not found", "code": "not_found"},
            )
        return Response(content=data, media_type=_artifact_media_type(data))

    @app.post("/api/v1/operations", status_code=202)
    def create_operation(body: OperationRequest) -> dict[str, Any]:
        raw_root = body.parameters.get("projectRoot")
        if isinstance(raw_root, str) and raw_root.strip() != "":
            require_allowed_root(root, raw_root, allowlist)
        job = insert_job(root, body)
        return {"id": job["id"], "state": job["state"], "operation": job["operation"]}

    @app.get("/api/v1/jobs")
    def jobs() -> dict[str, Any]:
        return {"schemaVersion": 1, "jobs": list_jobs(root)}

    @app.get("/api/v1/jobs/{job_id}")
    def job(job_id: str) -> dict[str, Any]:
        found = get_job(root, job_id)
        if found is None:
            raise JobNotFoundError(job_id)
        return found

    @app.get("/api/v1/jobs/{job_id}/events")
    def job_events(job_id: str) -> StreamingResponse:
        if get_job(root, job_id) is None:
            raise JobNotFoundError(job_id)
        return StreamingResponse(
            _event_stream(root, job_id),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    @app.post("/api/v1/jobs/{job_id}/cancel")
    def cancel(job_id: str) -> dict[str, Any]:
        return request_cancel(root, job_id)

    @app.post("/api/v1/projects/migrate")
    def migrate(body: MigrateRequest | None = None) -> dict[str, Any]:
        if body is not None and body.projectRoot is not None:
            target = require_allowed_root(root, body.projectRoot, allowlist)
        else:
            target = root
        return {"ok": True, "receipt": migrate_legacy_cache(target)}

    app.include_router(build_evaluations_router())
    app.include_router(build_studies_router())
    app.include_router(build_adopt_router())
    app.include_router(build_evaluate_router())
    app.include_router(build_qualify_router())
    app.include_router(build_preferences_router())
    app.include_router(build_boards_router())
    app.include_router(build_recipes_router())
    app.include_router(build_segment_fit_router())
    app.include_router(build_optical_router())
    app.include_router(build_compare_router())
    app.include_router(build_references_router())

    return app


def _lifespan(runner: JobRunner):
    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        await runner.start()
        try:
            yield
        finally:
            await runner.stop()

    return lifespan


async def _event_stream(project_root: Path, job_id: str):
    last_id = 0
    idle = 0
    while True:
        events = await asyncio.to_thread(
            list_job_events,
            project_root,
            job_id,
            after_id=last_id,
        )
        for event in events:
            last_id = int(event["id"])
            idle = 0
            yield _sse("progress", event)
        current = await asyncio.to_thread(get_job, project_root, job_id)
        if current is None:
            yield _sse("error", {"error": "job was not found", "code": "not_found"})
            return
        if str(current["state"]) in _TERMINAL:
            yield _sse("done", {"id": job_id, "state": current["state"]})
            return
        idle += 1
        if idle >= 75:
            idle = 0
            yield ": keepalive\n\n"
        await asyncio.sleep(0.2)


def _sse(event: str, payload: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, separators=(',', ':'))}\n\n"
