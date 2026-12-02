"""Observation generation route.

Renders through the same Node ``design.render`` path as optical studies
(``design_render_png``), publishes the PNG, and returns ``ObservationResult``
fields with optical measurements.

With ``MOTIF_OBSERVE_STUB=1``, publishes an 8x8 PNG for tests that already
depend on the stub path.
"""

from __future__ import annotations

import os
import threading
from typing import Any, Literal

import cv2
import numpy as np
from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from motif_server.api.binding import require_allowed_root
from motif_server.contracts.models import ObservationKind, ObservationResult
from motif_server.optical import design_render as design_render_mod
from motif_server.optical.design_render import design_render_png
from motif_server.optical.measure import measure_optical
from motif_server.persistence.artifacts import publish_object
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.jsonutil import is_sha256_hex
from motif_server.persistence.layout import resolve_project_root

_STUB_SIZE = 8
_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_STUB_REVISION = "0" * 64

# Capture the worker envelope from inside design_render_png so revisionHash is
# available without a second Node spawn. Capture is off unless set on this
# thread for an observation render.
_spawn_tls = threading.local()
_original_spawn = design_render_mod._spawn_node_worker


def _spawn_node_worker_capturing(request: dict[str, Any]) -> dict[str, Any]:
    envelope = _original_spawn(request)
    if getattr(_spawn_tls, "capture", False):
        _spawn_tls.envelope = envelope
    return envelope


design_render_mod._spawn_node_worker = _spawn_node_worker_capturing


class ObservationGenerateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    schemaVersion: Literal[1] = 1
    selector: str = Field(min_length=1)
    kind: ObservationKind
    width: int = Field(gt=0)


def build_observations_router() -> APIRouter:
    router = APIRouter(tags=["observations"])

    @router.post("/api/v1/observations/generate")
    def generate(body: ObservationGenerateBody, request: Request) -> dict[str, Any]:
        require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        root = resolve_project_root(body.projectRoot)
        selector = _require_explicit_selector(body.selector)

        if _observe_stub_enabled():
            return _stub_observation(
                root,
                selector=selector,
                kind=body.kind,
                width=body.width,
            )

        png_bytes, revision_hash = _design_render_png_with_revision(
            root,
            selector=selector,
            width=body.width,
            project_id=root.name or "project",
        )
        published = publish_object(root, png_bytes)
        rgba = _decode_png_rgba(png_bytes)
        report = measure_optical(rgba, artifact_sha256=published.sha256)
        result = ObservationResult(
            schemaVersion=1,
            selector=selector,
            kind=body.kind,
            width=body.width,
            artifactSha256=published.sha256,
            revisionHash=revision_hash,
            measurements=report.measurements,
        )
        payload = result.model_dump(mode="json")
        payload["ok"] = True
        return payload

    return router


def _require_explicit_selector(selector: str) -> str:
    text = selector.strip()
    if text == "":
        raise PersistenceError("selector is required", "invalid_request")
    if "/" not in text:
        raise PersistenceError(
            "selector must be design/variant",
            "invalid_request",
        )
    return text


def _design_render_png_with_revision(
    project_root: Any,
    *,
    selector: str,
    width: int,
    project_id: str,
) -> tuple[bytes, str]:
    """Call ``design_render_png``; return PNG bytes and revision identity.

    Width is the requested pixel size (size-like parameter → profile canvas).
    Revision comes from the worker envelope ``revisionHash`` diagnostic, or
    ``renderIdentity`` when revision is absent.
    """
    canvas = int(width)
    if canvas < 1:
        raise PersistenceError("width must be a positive integer", "invalid_request")

    _spawn_tls.capture = True
    _spawn_tls.envelope = None
    try:
        png = design_render_png(
            project_root,
            selector=selector,
            parameter="width",
            value=canvas,
            project_id=project_id,
        )
        envelope = getattr(_spawn_tls, "envelope", None)
    finally:
        _spawn_tls.capture = False
        _spawn_tls.envelope = None

    if not isinstance(envelope, dict):
        raise PersistenceError(
            "design.render envelope was not captured",
            "render_failed",
        )
    return png, _revision_hash_from_envelope(envelope)


def _revision_hash_from_envelope(envelope: dict[str, Any]) -> str:
    diagnostics = envelope.get("diagnostics")
    revision: str | None = None
    render_identity: str | None = None
    if isinstance(diagnostics, list):
        for item in diagnostics:
            if not isinstance(item, str):
                continue
            if item.startswith("revisionHash "):
                value = item[len("revisionHash ") :].strip()
                if is_sha256_hex(value):
                    revision = value
            elif item.startswith("renderIdentity "):
                value = item[len("renderIdentity ") :].strip()
                if is_sha256_hex(value):
                    render_identity = value
    if revision is not None:
        return revision
    if render_identity is not None:
        return render_identity
    raise PersistenceError(
        "design.render envelope did not include revisionHash or renderIdentity",
        "render_failed",
    )


def _stub_observation(
    project_root: Any,
    *,
    selector: str,
    kind: ObservationKind,
    width: int,
) -> dict[str, Any]:
    png = _stub_png_bytes()
    published = publish_object(project_root, png)
    rgba = _decode_png_rgba(png)
    report = measure_optical(rgba, artifact_sha256=published.sha256)
    result = ObservationResult(
        schemaVersion=1,
        selector=selector,
        kind=kind,
        width=width,
        artifactSha256=published.sha256,
        revisionHash=_STUB_REVISION,
        measurements=report.measurements,
    )
    payload = result.model_dump(mode="json")
    payload["ok"] = True
    payload["stub"] = True
    return payload


def _observe_stub_enabled() -> bool:
    raw = os.environ.get("MOTIF_OBSERVE_STUB", "").strip().lower()
    return raw in {"1", "true", "yes", "on"}


def _stub_png_bytes() -> bytes:
    bgra = np.zeros((_STUB_SIZE, _STUB_SIZE, 4), dtype=np.uint8)
    # Opaque black square — deterministic stub observation artifact.
    bgra[:, :, 3] = 255
    ok, encoded = cv2.imencode(".png", bgra)
    if not ok:
        raise RuntimeError("failed to encode observation stub PNG")
    return encoded.tobytes()


def _decode_png_rgba(data: bytes) -> np.ndarray:
    if not data.startswith(_PNG_SIGNATURE):
        raise PersistenceError(
            "observation render requires PNG bytes",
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
