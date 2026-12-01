"""Recipe preview/export and identity qualify/export routes.

Reuses the Node ``buildRecipeBundle`` helper for recipe rasterization. Does not
treat caller claims as evidence for identity qualification.
"""

from __future__ import annotations

import base64
import json
import os
import subprocess
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Request

from motif_server.api.binding import require_allowed_root
from pydantic import BaseModel, ConfigDict, Field

from motif_server.contracts.models import ArtifactRef, ExportManifest
from motif_server.persistence.artifacts import publish_object
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.layout import resolve_project_root

_POLICY_PRODUCTION = "identity.production"
_REQUIRED_ROLES = ("mark", "wordmark", "lockup", "theme", "small", "mono")
_COLOR_LIKE = (
    "transparent",
    "currentcolor",
)


class RecipeBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    recipe: str = Field(min_length=1)
    selector: str = Field(min_length=1)


class IdentityQualifyBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    identityId: str = Field(min_length=1)
    policyId: str = Field(min_length=1)
    parameters: dict[str, Any] | None = None


class IdentityExportBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    identityId: str = Field(min_length=1)
    profile: str | None = None


def build_recipes_router() -> APIRouter:
    router = APIRouter(tags=["recipes"])

    @router.post("/api/v1/recipes/preview")
    def recipes_preview(body: RecipeBody, request: Request) -> dict[str, Any]:
        _require_body_root(request, body.projectRoot)
        return preview_recipe(body.projectRoot, body.recipe, body.selector)

    @router.post("/api/v1/recipes/export")
    def recipes_export(body: RecipeBody, request: Request) -> dict[str, Any]:
        _require_body_root(request, body.projectRoot)
        return export_recipe(body.projectRoot, body.recipe, body.selector)

    @router.post("/api/v1/identity/qualify")
    def identity_qualify_route(body: IdentityQualifyBody, request: Request) -> dict[str, Any]:
        _require_body_root(request, body.projectRoot)
        return qualify_identity(
            body.projectRoot,
            body.identityId,
            body.policyId,
            body.parameters,
        )

    @router.post("/api/v1/identity/export")
    def identity_export_route(body: IdentityExportBody, request: Request) -> dict[str, Any]:
        _require_body_root(request, body.projectRoot)
        return export_identity(
            body.projectRoot,
            body.identityId,
            profile=body.profile,
        )

    return router


def _require_body_root(request: Request, project_root: str) -> None:
    require_allowed_root(
        request.app.state.project_root,
        project_root,
        request.app.state.allowlist,
    )


def preview_recipe(project_root: Path | str, recipe: str, selector: str) -> dict[str, Any]:
    """Build a recipe bundle and return a preview descriptor (no publish)."""
    bundle = _recipe_bundle(project_root, recipe, selector)
    primary_sha = bundle.get("primarySvgSha256")
    if not isinstance(primary_sha, str) or primary_sha == "":
        raise PersistenceError("recipe bundle did not include a primary SVG", "export_failed")
    files = [_preview_file_entry(file) for file in bundle["files"]]
    return {
        "operation": "recipe.preview",
        "recipe": bundle["recipe"],
        "selector": selector,
        "designId": bundle["designId"],
        "variantId": bundle["variantId"],
        "primarySvgSha256": primary_sha,
        "primarySvgRelativePath": bundle.get("primarySvgRelativePath"),
        "preview": {
            "schemaVersion": 1,
            "recipe": bundle["recipe"],
            "designId": bundle["designId"],
            "variantId": bundle["variantId"],
            "fileCount": len(files),
            "primarySvgSha256": primary_sha,
        },
        "files": files,
    }


def export_recipe(project_root: Path | str, recipe: str, selector: str) -> dict[str, Any]:
    """Publish each recipe bundle file and return an ExportManifest."""
    root = resolve_project_root(project_root)
    bundle = _recipe_bundle(root, recipe, selector)
    refs: list[ArtifactRef] = []
    for file in bundle["files"]:
        data = base64.b64decode(file["base64"], validate=True)
        published = publish_object(root, data, expected_sha256=file["sha256"])
        refs.append(
            ArtifactRef(
                schemaVersion=1,
                id=str(file["id"]),
                sha256=published.sha256,
                mediaType=str(file["mediaType"]),
                bytes=published.byte_size,
            )
        )
    manifest = ExportManifest(
        schemaVersion=1,
        identityId=str(bundle["designId"]),
        profile=str(bundle["recipe"]),
        files=refs,
    )
    return {
        "operation": "recipe.export",
        "selector": selector,
        "manifest": manifest.model_dump(mode="json"),
    }


def qualify_identity(
    project_root: Path | str,
    identity_id: str,
    policy_id: str,
    parameters: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Check the identity definition for approved roles. Claims are not evidence."""
    _ = parameters  # Agent-supplied claims / role assertions are not evidence.
    definition = _load_identity(project_root, identity_id)
    present = _present_roles(definition)
    policy = policy_id if isinstance(policy_id, str) else ""

    if policy != _POLICY_PRODUCTION:
        return {
            "schemaVersion": 1,
            "operation": "identity.qualify",
            "policyId": policy,
            "identityId": identity_id,
            "passed": False,
            "missing": list(_REQUIRED_ROLES),
            "present": sorted(present),
            "diagnostics": [
                {
                    "schemaVersion": 1,
                    "severity": "error",
                    "code": "identity.unknown-policy",
                    "message": f"unknown identity policy {policy}",
                }
            ],
        }

    missing = [role for role in _REQUIRED_ROLES if role not in present]
    passed = len(missing) == 0
    diagnostics: list[dict[str, Any]] = []
    if missing:
        diagnostics.append(
            {
                "schemaVersion": 1,
                "severity": "error",
                "code": "identity.missing-role",
                "message": f"missing required roles: {', '.join(missing)}",
            }
        )
    return {
        "schemaVersion": 1,
        "operation": "identity.qualify",
        "policyId": policy,
        "identityId": identity_id,
        "passed": passed,
        "missing": missing,
        "present": sorted(present),
        "diagnostics": diagnostics,
    }


def export_identity(
    project_root: Path | str,
    identity_id: str,
    *,
    profile: str | None = None,
) -> dict[str, Any]:
    """Publish one artifact per present approved identity role."""
    root = resolve_project_root(project_root)
    payload = _run_export_helper(
        {
            "op": "identity.roles",
            "projectRoot": str(root),
            "identityId": identity_id,
        }
    )
    files = payload.get("files")
    if not isinstance(files, list):
        raise PersistenceError("identity.roles returned no files", "export_failed")

    refs: list[ArtifactRef] = []
    for file in files:
        if not isinstance(file, dict):
            continue
        role_id = file.get("id")
        if not isinstance(role_id, str) or role_id.strip() == "":
            continue
        data = base64.b64decode(str(file["base64"]), validate=True)
        expected = file.get("sha256")
        published = publish_object(
            root,
            data,
            expected_sha256=expected if isinstance(expected, str) else None,
        )
        refs.append(
            ArtifactRef(
                schemaVersion=1,
                id=role_id,
                sha256=published.sha256,
                mediaType=str(file.get("mediaType") or "application/octet-stream"),
                bytes=published.byte_size,
            )
        )

    role_ids = {ref.id for ref in refs}
    if role_ids <= {"favicon"} or (
        len(role_ids) == 1 and next(iter(role_ids), "").startswith("favicon")
    ):
        raise PersistenceError(
            "identity.export requires approved role artifacts, not only favicon",
            "export_failed",
        )

    manifest = ExportManifest(
        schemaVersion=1,
        identityId=identity_id,
        profile=profile if isinstance(profile, str) and profile.strip() else "identity",
        files=refs,
    )
    return {
        "operation": "identity.export",
        "manifest": manifest.model_dump(mode="json"),
        "roles": payload.get("roles") if isinstance(payload.get("roles"), dict) else {},
    }


def _present_roles(definition: dict[str, Any]) -> set[str]:
    present: set[str] = set()
    marks = definition.get("marks")
    wordmarks = definition.get("wordmarks")
    lockups = definition.get("lockups")
    themes = definition.get("themes")
    contexts = definition.get("contexts")

    if isinstance(marks, dict):
        if _nonempty(marks.get("primary")):
            present.add("mark")
        if _nonempty(marks.get("small")):
            present.add("small")
        if _nonempty(marks.get("mono")):
            present.add("mono")
    if isinstance(wordmarks, dict) and _nonempty(wordmarks.get("primary")):
        present.add("wordmark")
    if isinstance(lockups, dict):
        if _nonempty(lockups.get("primary")):
            present.add("lockup")
        else:
            values = [
                value
                for value in lockups.values()
                if isinstance(value, str) and value.strip() != ""
            ]
            if len(values) == 1:
                present.add("lockup")
    if isinstance(themes, dict) and _nonempty(themes.get("default")):
        palette = _palette_roles(contexts if isinstance(contexts, dict) else {})
        if palette:
            present.add("theme")
    return present


def _palette_roles(contexts: dict[str, Any]) -> dict[str, str]:
    roles: dict[str, str] = {}
    for role, value in contexts.items():
        if not isinstance(value, str):
            continue
        trimmed = value.strip()
        if _looks_like_color(trimmed):
            roles[role] = trimmed
    return roles


def _looks_like_color(value: str) -> bool:
    lower = value.lower()
    if lower in _COLOR_LIKE:
        return True
    if value.startswith("#") and 4 <= len(value) <= 9:
        return True
    if lower.startswith(("rgb(", "rgba(", "hsl(", "hsla(")):
        return True
    return False


def _nonempty(value: object) -> bool:
    return isinstance(value, str) and value.strip() != ""


def _load_identity(project_root: Path | str, identity_id: str) -> dict[str, Any]:
    root = resolve_project_root(project_root)
    payload = _run_export_helper(
        {
            "op": "identity.load",
            "projectRoot": str(root),
            "identityId": identity_id,
        }
    )
    identity = payload.get("identity")
    if not isinstance(identity, dict):
        raise PersistenceError(f"identity not found: {identity_id}", "not_found")
    return identity


def _recipe_bundle(project_root: Path | str, recipe: str, selector: str) -> dict[str, Any]:
    root = resolve_project_root(project_root)
    payload = _run_export_helper(
        {
            "op": "recipe.bundle",
            "projectRoot": str(root),
            "recipe": recipe,
            "selector": selector,
        }
    )
    files = payload.get("files")
    if not isinstance(files, list) or len(files) == 0:
        raise PersistenceError("recipe.bundle returned no files", "export_failed")
    return payload


def _run_export_helper(request: dict[str, Any]) -> dict[str, Any]:
    script = _export_helper_script()
    if not script.is_file():
        raise PersistenceError(
            f"export helper is not available at {script}",
            "worker_start",
        )
    node = os.environ.get("MOTIF_NODE", "node")
    env = os.environ.copy()
    env["NODE_NO_WARNINGS"] = "1"
    try:
        completed = subprocess.run(
            [node, str(script)],
            input=json.dumps(request).encode("utf-8"),
            capture_output=True,
            cwd=str(_repo_root()),
            env=env,
            check=False,
            timeout=120,
        )
    except subprocess.TimeoutExpired as exc:
        raise PersistenceError("export helper timed out", "export_failed") from exc
    except OSError as exc:
        raise PersistenceError(
            f"export helper failed to start: {exc}",
            "worker_start",
        ) from exc

    stdout = completed.stdout.decode("utf-8", errors="replace").strip()
    stderr = completed.stderr.decode("utf-8", errors="replace").strip()
    parsed: object
    try:
        parsed = json.loads(stdout) if stdout else None
    except json.JSONDecodeError:
        parsed = None

    if completed.returncode != 0:
        if isinstance(parsed, dict) and isinstance(parsed.get("error"), str):
            code = parsed.get("code")
            raise PersistenceError(
                parsed["error"],
                code if isinstance(code, str) and code else "export_failed",
            )
        message = stderr or stdout or "export helper failed"
        raise PersistenceError(message, "export_failed")

    if not isinstance(parsed, dict) or parsed.get("ok") is not True:
        if isinstance(parsed, dict) and isinstance(parsed.get("error"), str):
            code = parsed.get("code")
            raise PersistenceError(
                parsed["error"],
                code if isinstance(code, str) and code else "export_failed",
            )
        raise PersistenceError("export helper returned invalid JSON", "export_failed")
    return parsed


def _export_helper_script() -> Path:
    override = os.environ.get("MOTIF_EXPORT_HELPER")
    if override:
        return Path(override)
    return _repo_root() / "packages" / "service" / "bin" / "export-helper.mjs"


def _repo_root() -> Path:
    # python/motif_server/api/recipes.py -> repository root
    return Path(__file__).resolve().parents[3]


def _preview_file_entry(file: dict[str, Any]) -> dict[str, Any]:
    entry: dict[str, Any] = {
        "relativePath": file["relativePath"],
        "mediaType": file["mediaType"],
        "bytes": file["bytes"],
        "sha256": file["sha256"],
    }
    width = file.get("width")
    height = file.get("height")
    if isinstance(width, (int, float)):
        entry["width"] = width
    if isinstance(height, (int, float)):
        entry["height"] = height
    return entry
