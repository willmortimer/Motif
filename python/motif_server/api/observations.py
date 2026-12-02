"""Observation generation route.

When a design.render callback is not available, returns
``observation_render_required`` instead of searching unrelated receipts.
With ``MOTIF_OBSERVE_STUB=1``, publishes an 8x8 PNG and returns its id.
"""

from __future__ import annotations

import os
from typing import Any, Literal

import cv2
import numpy as np
from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from motif_server.api.binding import require_allowed_root
from motif_server.contracts.models import ObservationKind
from motif_server.persistence.artifacts import publish_object

_STUB_SIZE = 8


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
        root = require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        selector = body.selector.strip()
        if selector == "":
            return {
                "ok": False,
                "code": "invalid_request",
                "error": "selector is required",
            }

        if _observe_stub_enabled():
            artifact_id = _publish_stub_png(root)
            return {
                "ok": True,
                "schemaVersion": 1,
                "selector": selector,
                "kind": body.kind,
                "width": body.width,
                "artifactId": artifact_id,
                "stub": True,
            }

        # Safe path: do not invent a design.render or scan unrelated receipts.
        return {
            "ok": False,
            "code": "observation_render_required",
            "error": (
                "observation generation requires a design.render callback; "
                "set MOTIF_OBSERVE_STUB=1 for an 8x8 PNG stub"
            ),
            "selector": selector,
            "kind": body.kind,
            "width": body.width,
            "artifactId": None,
        }

    return router


def _observe_stub_enabled() -> bool:
    raw = os.environ.get("MOTIF_OBSERVE_STUB", "").strip().lower()
    return raw in {"1", "true", "yes", "on"}


def _publish_stub_png(project_root: Any) -> str:
    bgra = np.zeros((_STUB_SIZE, _STUB_SIZE, 4), dtype=np.uint8)
    # Opaque black square — deterministic stub observation artifact.
    bgra[:, :, 3] = 255
    ok, encoded = cv2.imencode(".png", bgra)
    if not ok:
        raise RuntimeError("failed to encode observation stub PNG")
    published = publish_object(project_root, encoded.tobytes())
    return published.sha256
