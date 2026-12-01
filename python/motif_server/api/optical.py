"""Optical measure and parameter-study routes.

Parent mounts ``build_optical_router()``. Study rendering through the Node
``design.render`` worker is not wired here (would require runner.py changes);
the study route returns ``render_callback_required`` unless
``MOTIF_OPTICAL_RENDER_STUB`` is set for local stub PNGs.
"""

from __future__ import annotations

import os
from typing import Any

import cv2
import numpy as np
from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from motif_server.api.binding import require_allowed_root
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


class OpticalStudyBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    designId: str = Field(min_length=1)
    parameter: str = Field(min_length=1)
    stops: list[float | int] | None = None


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
        report = measure_optical(rgba, artifact_sha256=digest)
        return report.model_dump(mode="json")

    @router.post("/api/v1/optical/study")
    def optical_study(body: OpticalStudyBody, request: Request) -> dict[str, Any]:
        require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        if not _optical_render_stub_enabled():
            raise PersistenceError(
                "optical study requires an injected render callback; "
                "set MOTIF_OPTICAL_RENDER_STUB=1 for local stub PNG renders",
                "render_callback_required",
            )
        stops: list[Any] = (
            list(body.stops) if body.stops is not None else default_size_stops()
        )
        study = run_optical_study(
            body.projectRoot,
            design_id=body.designId,
            parameter=body.parameter,
            stops=stops,
            render=_stub_size_png_render,
        )
        payload = study.model_dump(mode="json")
        payload["operation"] = "optical.study"
        return payload

    return router


def _optical_render_stub_enabled() -> bool:
    raw = os.environ.get("MOTIF_OPTICAL_RENDER_STUB", "").strip().lower()
    return raw in {"1", "true", "yes", "on"}


def _stub_size_png_render(value: Any) -> bytes:
    """Centered opaque disk PNG whose canvas size tracks the stop value."""
    try:
        size = int(value)
    except (TypeError, ValueError) as exc:
        raise PersistenceError(
            f"stub render expected numeric stop, got {value!r}",
            "invalid_request",
        ) from exc
    if size < 1:
        raise PersistenceError("stub render size must be >= 1", "invalid_request")
    bgra = np.zeros((size, size, 4), dtype=np.uint8)
    center = (size // 2, size // 2)
    radius = max(1, size // 3)
    cv2.circle(bgra, center, radius, (0, 0, 0, 255), thickness=-1)
    ok, encoded = cv2.imencode(".png", bgra)
    if not ok:
        raise PersistenceError("stub PNG encode failed", "render_failed")
    return encoded.tobytes()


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
