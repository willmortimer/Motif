"""Raster visual comparison route. Returns VisualComparison; no critique model."""

from __future__ import annotations

from typing import Any

import numpy as np
from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from motif_server.api.binding import require_allowed_root
from motif_server.contracts.models import ComparisonPurpose
from motif_server.evaluation.errors import EvaluationError
from motif_server.evaluation.visual import compare_rasters


class CompareBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    purpose: ComparisonPurpose
    alignment: str = Field(min_length=1)
    background: str = Field(min_length=1)
    renderer: str = Field(min_length=1)
    left: list[Any]
    right: list[Any]


def build_compare_router() -> APIRouter:
    router = APIRouter(tags=["compare"])

    @router.post("/api/v1/compare")
    def compare(body: CompareBody, request: Request) -> dict[str, Any]:
        require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        left = _as_rgba(body.left, name="left")
        right = _as_rgba(body.right, name="right")
        try:
            result = compare_rasters(
                left,
                right,
                purpose=body.purpose,
                alignment=body.alignment,
                background=body.background,
                renderer=body.renderer,
            )
        except (TypeError, ValueError) as exc:
            raise EvaluationError(str(exc), "invalid_comparison") from exc
        dump = result.model_dump(mode="json")
        return {"ok": True, "operation": "evaluation.compare", **dump}

    return router


def _as_rgba(value: Any, *, name: str) -> np.ndarray:
    try:
        array = np.asarray(value, dtype=np.uint8)
    except (TypeError, ValueError) as exc:
        raise EvaluationError(
            f"{name} must be HxWx4 uint8 nested lists",
            "invalid_comparison",
        ) from exc
    if array.ndim != 3 or array.shape[2] != 4:
        raise EvaluationError(
            f"{name} must have shape HxWx4, got {getattr(array, 'shape', None)}",
            "invalid_comparison",
        )
    return array
