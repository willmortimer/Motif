"""Segment-fit route. Parent mounts this router into the app."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from motif_server.api.binding import require_allowed_root
from motif_server.fitting.segments import segment_contour


class SegmentFitBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    contourId: str = Field(min_length=1)
    points: list[list[float]] = Field(min_length=1)


def build_segment_fit_router() -> APIRouter:
    router = APIRouter(tags=["segment-fit"])

    @router.post("/api/v1/segment-fit")
    def segment_fit(body: SegmentFitBody, request: Request) -> dict[str, Any]:
        require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        points = [(float(pair[0]), float(pair[1])) for pair in body.points if len(pair) >= 2]
        report = segment_contour(points, contour_id=body.contourId)
        payload = report.model_dump(mode="json")
        payload["operation"] = "reference.segment-fit"
        return payload

    return router
