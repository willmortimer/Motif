"""Study adopt route. Writes a design module only with an explicit destination."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from motif_server.reconstruction.errors import ReconstructionError
from motif_server.reconstruction.study import run_study_adopt


class AdoptBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    candidateId: str = Field(min_length=1)
    destination: str = Field(min_length=1)
    expectedSourceDigest: str | None = None


def build_adopt_router() -> APIRouter:
    router = APIRouter(tags=["studies"])

    @router.post("/api/v1/studies/{study_id}/adopt")
    def adopt(request: Request, study_id: str, body: AdoptBody) -> dict[str, Any]:
        root = request.app.state.project_root
        result = run_study_adopt(
            root,
            study_id=study_id,
            candidate_id=body.candidateId,
            destination=body.destination,
            expected_source_digest=body.expectedSourceDigest,
        )
        try:
            design_rel = result.designPath.relative_to(root.resolve()).as_posix()
        except ValueError:
            design_rel = result.designPath.as_posix()
        return {
            "ok": True,
            "operation": "study.adopt",
            "studyId": result.studyId,
            "designPath": design_rel,
            "sourceDigest": result.sourceDigest,
            "receipt": result.receipt.model_dump(mode="python"),
            "record": result.record,
        }

    return router


def reconstruction_error_handler(
    _request: object, exc: ReconstructionError
) -> JSONResponse:
    status = 404 if exc.code in {"study_not_found", "candidate_not_found", "not_found"} else 400
    return JSONResponse(
        status_code=status,
        content={"error": exc.message, "code": exc.code},
    )
