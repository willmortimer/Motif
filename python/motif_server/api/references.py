"""Reference registry routes. Parent mounts this router into the app."""

from __future__ import annotations

import base64
import binascii
from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from motif_server.api.binding import require_allowed_root
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.references import list_references, register_reference
from motif_server.references.errors import ReferenceError
from motif_server.references.pack import load_reference_pack


class RegisterReferenceBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    id: str = Field(min_length=1)
    role: str = Field(min_length=1)
    importance: str = Field(min_length=1)
    group: str = ""
    description: str = ""
    packId: str | None = None
    mediaType: str = Field(min_length=1)
    bytesBase64: str = Field(min_length=1)


class ListReferencesBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)


class PackReferencesBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    path: str = Field(min_length=1)


def build_references_router() -> APIRouter:
    router = APIRouter(tags=["references"])

    @router.post("/api/v1/references/register")
    def register(body: RegisterReferenceBody, request: Request) -> dict[str, Any]:
        root = require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        data = _decode_bytes_base64(body.bytesBase64)
        record = register_reference(
            root,
            id=body.id,
            data=data,
            media_type=body.mediaType,
            role=body.role,
            importance=body.importance,
            group=body.group,
            description=body.description,
            pack_id=body.packId,
            kind="original",
        )
        payload = dict(record)
        payload["operation"] = "reference.register"
        return payload

    @router.get("/api/v1/references/list")
    def list_get(request: Request, projectRoot: str) -> dict[str, Any]:
        root = require_allowed_root(
            request.app.state.project_root,
            projectRoot,
            request.app.state.allowlist,
        )
        return _list_payload(root)

    @router.post("/api/v1/references/list")
    def list_post(body: ListReferencesBody, request: Request) -> dict[str, Any]:
        root = require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        return _list_payload(root)

    @router.get("/api/v1/references/pack")
    def pack_get(request: Request, projectRoot: str, path: str) -> dict[str, Any]:
        root = require_allowed_root(
            request.app.state.project_root,
            projectRoot,
            request.app.state.allowlist,
        )
        return _pack_payload(root, path)

    @router.post("/api/v1/references/pack")
    def pack_post(body: PackReferencesBody, request: Request) -> dict[str, Any]:
        root = require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        return _pack_payload(root, body.path)

    return router


def _list_payload(root: Any) -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "references": list_references(root),
        "operation": "reference.list",
    }


def _pack_payload(root: Any, path: str) -> dict[str, Any]:
    try:
        return load_reference_pack(root, path)
    except ReferenceError as exc:
        raise PersistenceError(exc.message, exc.code) from exc


def _decode_bytes_base64(value: str) -> bytes:
    try:
        return base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise PersistenceError("bytesBase64 is not valid base64", "invalid_request") from exc
