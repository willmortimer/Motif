"""Artifact qualification route. Parent mounts this router into the app."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request

from motif_server.api.binding import require_allowed_root
from pydantic import BaseModel, ConfigDict, Field

from motif_server.qualification.artifact import qualify_stored_artifact


class QualifyBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    artifactSha256: str = Field(min_length=1)
    policyId: str = Field(min_length=1)
    parameters: dict[str, Any] | None = None


def build_qualify_router() -> APIRouter:
    router = APIRouter(tags=["qualify"])

    @router.post("/api/v1/qualify")
    def qualify(body: QualifyBody, request: Request) -> dict[str, Any]:
        require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        return qualify_stored_artifact(
            body.projectRoot,
            body.artifactSha256,
            body.policyId,
            body.parameters,
        )

    return router
