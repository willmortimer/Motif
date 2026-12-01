"""Evaluation check routes. Critique text is caller-supplied; no model provider."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from motif_server.evaluation.engine import (
    run_engineering_checks,
    run_perceptual_checks,
    submit_critique,
)
from motif_server.evaluation.errors import EvaluationError


class EngineeringBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revisionHash: str
    observation: dict[str, Any]


class PerceptualBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revisionHash: str
    observationA: dict[str, Any] | None = None
    observationB: dict[str, Any] | None = None


class CritiqueBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    subjectId: str
    summary: str = Field(min_length=1)
    observationId: str


def build_evaluate_router() -> APIRouter:
    router = APIRouter(tags=["evaluate"])

    @router.post("/api/v1/evaluate/engineering")
    def engineering(request: Request, body: EngineeringBody) -> dict[str, Any]:
        root = request.app.state.project_root
        records = run_engineering_checks(
            root,
            revision_hash=body.revisionHash,
            observation=body.observation,
        )
        return {"ok": True, "mode": "engineering", "records": records}

    @router.post("/api/v1/evaluate/perceptual")
    def perceptual(request: Request, body: PerceptualBody) -> dict[str, Any]:
        root = request.app.state.project_root
        records = run_perceptual_checks(
            root,
            revision_hash=body.revisionHash,
            observation_a=body.observationA,
            observation_b=body.observationB,
        )
        return {"ok": True, "mode": "perceptual", "records": records}

    @router.post("/api/v1/evaluate/critique")
    def critique(request: Request, body: CritiqueBody) -> dict[str, Any]:
        root = request.app.state.project_root
        record = submit_critique(
            root,
            subject_id=body.subjectId,
            summary=body.summary,
            observation_id=body.observationId,
        )
        return {"ok": True, "mode": "critique", "record": record}

    return router


def evaluation_error_handler(_request: object, exc: EvaluationError) -> JSONResponse:
    status = 400
    if exc.code in {"missing_observation", "invalid_subject", "invalid_summary"}:
        status = 400
    return JSONResponse(
        status_code=status,
        content={"error": exc.message, "code": exc.code},
    )
