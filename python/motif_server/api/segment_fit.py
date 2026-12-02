"""Segment-fit route. Parent mounts this router into the app."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator

from motif_server.api.binding import require_allowed_root
from motif_server.fitting.segments import segment_contour
from motif_server.imaging.prepare import decode_raster_bytes, prepare_image
from motif_server.imaging.segment import segment_prepared
from motif_server.persistence.artifacts import read_object_bytes
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.layout import resolve_project_root
from motif_server.persistence.references import get_reference


class SegmentFitBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    contourId: str = Field(min_length=1)
    points: list[list[float]] | None = None
    referenceId: str | None = None

    @model_validator(mode="after")
    def require_points_or_reference(self) -> "SegmentFitBody":
        has_points = self.points is not None and len(self.points) > 0
        has_reference = (
            isinstance(self.referenceId, str) and self.referenceId.strip() != ""
        )
        if not has_points and not has_reference:
            raise ValueError("points or referenceId is required")
        return self


def build_segment_fit_router() -> APIRouter:
    router = APIRouter(tags=["segment-fit"])

    @router.post("/api/v1/segment-fit")
    def segment_fit(body: SegmentFitBody, request: Request) -> dict[str, Any]:
        root = require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        if body.points is not None and len(body.points) > 0:
            points = [
                (float(pair[0]), float(pair[1]))
                for pair in body.points
                if len(pair) >= 2
            ]
        else:
            points = _points_for_reference(
                root,
                reference_id=str(body.referenceId),
                contour_id=body.contourId,
            )
        report = segment_contour(points, contour_id=body.contourId)
        payload = report.model_dump(mode="json")
        payload["operation"] = "reference.segment-fit"
        return payload

    return router


def _points_for_reference(
    project_root: Any,
    *,
    reference_id: str,
    contour_id: str,
) -> list[tuple[float, float]]:
    """Re-segment a stored reference and return one contour's points."""
    root = resolve_project_root(project_root)
    record = get_reference(root, reference_id.strip())
    if record is None:
        raise PersistenceError(
            f"reference {reference_id} was not found",
            "not_found",
        )
    data = read_object_bytes(root, str(record["sha256"]))
    if data is None:
        raise PersistenceError(
            f"reference {reference_id} bytes are missing",
            "not_found",
        )
    try:
        bgra, has_icc = decode_raster_bytes(data)
        prepared = prepare_image(bgra, has_icc_profile=has_icc)
    except ValueError as exc:
        raise PersistenceError(str(exc), "invalid_request") from exc
    segmented = segment_prepared(prepared)
    wanted = contour_id.strip()
    for contour in segmented.scene.contours:
        if contour.componentId == wanted:
            return [(float(x), float(y)) for x, y in contour.points]
    known = ", ".join(contour.componentId for contour in segmented.scene.contours)
    raise PersistenceError(
        f"contour {wanted} was not found on reference {reference_id}"
        + (f"; known contours: {known}" if known else "; no contours"),
        "not_found",
    )
