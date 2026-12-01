"""Study receipt lookup over existing job receipts (no second database)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.jobs import list_jobs


class StudyReceiptNotFoundError(PersistenceError):
    def __init__(self, study_id: str) -> None:
        super().__init__(f"study receipt {study_id} was not found", "not_found")
        self.study_id = study_id


def build_studies_router() -> APIRouter:
    router = APIRouter(tags=["studies"])

    @router.get("/api/v1/studies/{study_id}/receipt")
    def study_receipt(request: Request, study_id: str) -> dict[str, Any]:
        root = request.app.state.project_root
        for job in list_jobs(root):
            if str(job.get("operation")) != "study.generate":
                continue
            receipt = job.get("receipt")
            if not isinstance(receipt, dict):
                continue
            if _receipt_matches_study(receipt, study_id):
                return receipt
        raise StudyReceiptNotFoundError(study_id)

    return router


def _receipt_matches_study(receipt: dict[str, Any], study_id: str) -> bool:
    outputs = receipt.get("outputs")
    if isinstance(outputs, list):
        for item in outputs:
            if isinstance(item, dict) and str(item.get("id")) == study_id:
                return True
    diagnostics = receipt.get("diagnostics")
    if isinstance(diagnostics, list):
        marker = f"studyId={study_id}"
        for item in diagnostics:
            if isinstance(item, str) and (item == marker or item.startswith(marker)):
                return True
    return False


def study_receipt_not_found_handler(
    _request: object, exc: StudyReceiptNotFoundError
) -> JSONResponse:
    return JSONResponse(status_code=404, content={"error": exc.message, "code": exc.code})
