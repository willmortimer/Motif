"""Evaluation record routes. Validates EvaluationRecord; does not call critique."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from motif_server.contracts.models import EvaluationRecord
from motif_server.persistence.evaluations import (
    EvaluationNotFoundError,
    get_evaluation,
    list_evaluations_by_subject,
    put_evaluation,
)


def build_evaluations_router() -> APIRouter:
    router = APIRouter(tags=["evaluations"])

    @router.post("/api/v1/evaluations", status_code=201)
    def create_evaluation(request: Request, body: EvaluationRecord) -> dict[str, Any]:
        # Critique provider stays off here; records are stored as submitted.
        root = request.app.state.project_root
        return put_evaluation(root, body)

    @router.get("/api/v1/evaluations")
    def list_evaluations(request: Request, subjectId: str) -> list[dict[str, Any]]:
        root = request.app.state.project_root
        return list_evaluations_by_subject(root, subjectId)

    @router.get("/api/v1/evaluations/{evaluation_id}")
    def read_evaluation(request: Request, evaluation_id: str) -> dict[str, Any]:
        root = request.app.state.project_root
        found = get_evaluation(root, evaluation_id)
        if found is None:
            raise EvaluationNotFoundError(evaluation_id)
        return found

    return router


def evaluation_not_found_handler(
    _request: object, exc: EvaluationNotFoundError
) -> JSONResponse:
    return JSONResponse(status_code=404, content={"error": exc.message, "code": exc.code})
