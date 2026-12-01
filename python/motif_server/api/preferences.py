"""Compare preference routes. Append-only list per registered project root."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.preferences import (
    append_compare_preference,
    list_compare_preferences,
)


class ComparePreferenceBody(BaseModel):
    model_config = ConfigDict(extra="ignore")
    left: str = Field(min_length=1)
    right: str = Field(min_length=1)
    choice: Literal["left", "right"]
    projectRoot: str | None = None


def build_preferences_router() -> APIRouter:
    router = APIRouter(tags=["preferences"])

    @router.get("/api/v1/preferences")
    def read_preferences(request: Request) -> dict[str, Any]:
        root = request.app.state.project_root
        preferences = list_compare_preferences(root)
        return {"schemaVersion": 1, "preferences": preferences}

    @router.post("/api/v1/preferences")
    def create_preference(
        request: Request, body: ComparePreferenceBody
    ) -> dict[str, Any]:
        root = request.app.state.project_root
        preferences = append_compare_preference(
            root,
            left=body.left,
            right=body.right,
            choice=body.choice,
        )
        return {"schemaVersion": 1, "preferences": preferences}

    return router


def preference_validation_handler(
    _request: object, exc: PersistenceError
) -> JSONResponse:
    if exc.code == "validation":
        return JSONResponse(status_code=422, content={"error": exc.message, "code": exc.code})
    return JSONResponse(status_code=500, content={"error": exc.message, "code": exc.code})