"""Optical measure and parameter-study routes.

Parent mounts ``build_optical_router()``. Study stops render through the same
Node ``design.render`` worker path used by JobRunner. Unit tests inject a
local PNG render callback into ``run_optical_study``; the HTTP route does not
require ``MOTIF_OPTICAL_RENDER_STUB``.
"""

from __future__ import annotations

from typing import Any

import cv2
import numpy as np
from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from motif_server.api.binding import require_allowed_root
from motif_server.contracts.models import AnalysisMode
from motif_server.optical.design_render import (
    make_design_render_callback,
    selector_for_design,
)
from motif_server.optical.measure import measure_optical
from motif_server.optical.study import default_size_stops, run_optical_study
from motif_server.persistence.artifacts import read_object_bytes
from motif_server.persistence.errors import HashMismatchError, PersistenceError
from motif_server.persistence.jsonutil import is_sha256_hex
from motif_server.persistence.layout import resolve_project_root

_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


class OpticalMeasureBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    artifactSha256: str = Field(min_length=1)
    analysisMode: AnalysisMode = "alpha"
    background: str | None = None


class OpticalStudyBody(BaseModel):
    """HTTP study body.

    Accepts the frozen contract fields (``selector``, ``size``) while keeping
    legacy ``designId`` so existing callers keep working during the patch.
    """

    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    designId: str | None = Field(default=None, min_length=1)
    selector: str | None = Field(default=None, min_length=1)
    parameter: str = Field(min_length=1)
    stops: list[float | int] | None = None
    size: int | None = Field(default=None, gt=0)


def build_optical_router() -> APIRouter:
    router = APIRouter(tags=["optical"])

    @router.post("/api/v1/optical/measure")
    def optical_measure(body: OpticalMeasureBody, request: Request) -> dict[str, Any]:
        require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        root = resolve_project_root(body.projectRoot)
        digest = body.artifactSha256
        if not is_sha256_hex(digest):
            raise PersistenceError(
                "sha256 must be 64 lowercase hex characters",
                "invalid_request",
            )
        try:
            data = read_object_bytes(root, digest)
        except HashMismatchError as exc:
            raise PersistenceError(exc.message, exc.code) from exc
        if data is None:
            raise PersistenceError(
                f"artifact object {digest} was not found",
                "not_found",
            )
        rgba = _stored_bytes_to_rgba(data)
        report = measure_optical(
            rgba,
            artifact_sha256=digest,
            analysis_mode=body.analysisMode,
            background=body.background,
        )
        return report.model_dump(mode="json")

    @router.post("/api/v1/optical/study")
    def optical_study(body: OpticalStudyBody, request: Request) -> dict[str, Any]:
        require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        root = resolve_project_root(body.projectRoot)
        selector, design_id = _resolve_study_target(body)
        stops: list[Any] = (
            list(body.stops) if body.stops is not None else default_size_stops()
        )
        render = make_design_render_callback(
            root,
            selector=selector,
            parameter=body.parameter,
            size=body.size,
            project_id=root.name or "project",
        )
        study = run_optical_study(
            root,
            design_id=design_id,
            parameter=body.parameter,
            stops=stops,
            render=render,
            selector=selector,
        )
        payload = study.model_dump(mode="json")
        payload["operation"] = "optical.study"
        payload["selector"] = selector
        return payload

    return router


def _resolve_study_target(body: OpticalStudyBody) -> tuple[str, str]:
    """Prefer an explicit ``selector``; fall back to legacy ``designId``."""
    if body.selector is not None and body.selector.strip() != "":
        selector = body.selector.strip()
        if "/" not in selector:
            raise PersistenceError(
                "selector must be design/variant",
                "invalid_request",
            )
        design_id = (
            body.designId.strip()
            if body.designId is not None and body.designId.strip() != ""
            else selector.split("/", 1)[0]
        )
        return selector, design_id
    if body.designId is None or body.designId.strip() == "":
        raise PersistenceError(
            "selector or designId is required",
            "invalid_request",
        )
    return selector_for_design(body.designId), body.designId.strip()


def _stored_bytes_to_rgba(data: bytes) -> np.ndarray:
    if not data.startswith(_PNG_SIGNATURE):
        raise PersistenceError(
            "optical measure requires stored PNG bytes",
            "png_required",
        )
    array = np.frombuffer(data, dtype=np.uint8)
    decoded = cv2.imdecode(array, cv2.IMREAD_UNCHANGED)
    if decoded is None:
        raise PersistenceError("PNG bytes could not be decoded", "invalid_request")
    if decoded.ndim == 2:
        rgb = cv2.cvtColor(decoded, cv2.COLOR_GRAY2RGB)
        alpha = np.full(rgb.shape[:2], 255, dtype=np.uint8)
        return np.dstack([rgb, alpha])
    if decoded.ndim == 3 and decoded.shape[2] == 3:
        rgb = cv2.cvtColor(decoded, cv2.COLOR_BGR2RGB)
        alpha = np.full(rgb.shape[:2], 255, dtype=np.uint8)
        return np.dstack([rgb, alpha])
    if decoded.ndim == 3 and decoded.shape[2] == 4:
        return cv2.cvtColor(decoded, cv2.COLOR_BGRA2RGBA)
    raise PersistenceError(f"unsupported image shape {decoded.shape}", "invalid_request")
