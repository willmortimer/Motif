"""Load a YAML reference pack and register listed files.

Uses ``yaml.safe_load``. Pack load fails closed when a listed file is missing.
Relationships between images are never inferred.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic import ValidationError

from motif_server.contracts.models import ReferencePack, ReferencePackEntry
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.layout import resolve_project_root
from motif_server.persistence.references import register_reference
from motif_server.references.errors import ReferenceError

_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def load_reference_pack(
    project_root: Path | str,
    pack_path: Path | str,
) -> dict[str, Any]:
    """Parse a pack YAML inside the project and register each listed file.

    Missing files fail the load. Registered rows are always ``kind=original``.
    """
    root = resolve_project_root(project_root)
    path = _resolve_pack_path(root, pack_path)
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise ReferenceError(f"reference pack could not be read: {exc}", "invalid_path") from exc

    raw = parse_reference_pack_yaml(text)
    try:
        pack = ReferencePack(
            schemaVersion=1,
            id=str(raw["id"]),
            identity=str(raw["identity"]),
            brief=str(raw["brief"]),
            references=[
                ReferencePackEntry(
                    id=str(entry["id"]),
                    file=str(entry["file"]),
                    role=entry["role"],  # type: ignore[arg-type]
                    importance=entry["importance"],  # type: ignore[arg-type]
                    preserve=[str(item) for item in entry.get("preserve", [])],
                )
                for entry in raw["references"]
            ],
        )
    except ValidationError as exc:
        raise ReferenceError(
            f"reference pack failed validation: {exc.errors()[0]['msg']}",
            "invalid_pack",
        ) from exc

    registered: list[dict[str, Any]] = []
    for entry in pack.references:
        file_path = _resolve_pack_file(root, path.parent, entry.file)
        try:
            data = file_path.read_bytes()
        except OSError as exc:
            raise ReferenceError(
                f"reference file could not be read: {exc}",
                "invalid_path",
            ) from exc
        media_type = _guess_media_type(file_path, data)
        record = register_reference(
            root,
            id=entry.id,
            data=data,
            media_type=media_type,
            role=entry.role,
            importance=entry.importance,
            group=pack.identity,
            description="",
            pack_id=pack.id,
            kind="original",
        )
        registered.append(record)

    return {
        "pack": pack.model_dump(mode="json"),
        "references": registered,
        "operation": "reference.pack",
    }


def parse_reference_pack_yaml(text: str) -> dict[str, Any]:
    """Parse reference-pack YAML into a plain dict via ``yaml.safe_load``."""
    try:
        loaded = yaml.safe_load(text)
    except yaml.YAMLError as exc:
        raise ReferenceError(
            f"reference pack YAML is invalid: {exc}",
            "invalid_pack",
        ) from exc

    if not isinstance(loaded, dict):
        raise ReferenceError("reference pack must be a mapping", "invalid_pack")

    data: dict[str, Any] = {}
    for required in ("id", "identity", "brief"):
        value = loaded.get(required)
        if not isinstance(value, str) or value.strip() == "":
            raise ReferenceError(
                f"reference pack is missing {required}",
                "invalid_pack",
            )
        data[required] = value.strip()

    references_raw = loaded.get("references")
    if references_raw is None:
        data["references"] = []
    elif not isinstance(references_raw, list):
        raise ReferenceError("references must be a list", "invalid_pack")
    else:
        data["references"] = [_normalize_entry(entry) for entry in references_raw]

    unknown = set(loaded) - {"id", "identity", "brief", "references"}
    if unknown:
        key = sorted(unknown)[0]
        raise ReferenceError(f"unknown reference pack field {key!r}", "invalid_pack")

    return data


def _normalize_entry(entry: Any) -> dict[str, Any]:
    if not isinstance(entry, dict):
        raise ReferenceError("reference pack entry must be a mapping", "invalid_pack")
    normalized: dict[str, Any] = {}
    for required in ("id", "file", "role", "importance"):
        value = entry.get(required)
        if not isinstance(value, str) or value.strip() == "":
            raise ReferenceError(
                f"reference pack entry is missing {required}",
                "invalid_pack",
            )
        normalized[required] = value.strip()

    preserve = entry.get("preserve", [])
    if preserve is None:
        preserve = []
    if not isinstance(preserve, list) or not all(isinstance(item, str) for item in preserve):
        raise ReferenceError("preserve must be a list of strings", "invalid_pack")
    normalized["preserve"] = [item for item in preserve]

    unknown = set(entry) - {"id", "file", "role", "importance", "preserve"}
    if unknown:
        key = sorted(unknown)[0]
        raise ReferenceError(f"unknown reference entry field {key!r}", "invalid_pack")
    return normalized


def _resolve_pack_path(root: Path, pack_path: Path | str) -> Path:
    raw = str(pack_path).strip()
    if raw == "":
        raise PersistenceError("pack path is required", "invalid_request")
    if "://" in raw:
        raise ReferenceError(
            "pack path must be a local file path; URLs are not fetched",
            "invalid_request",
        )
    path = Path(raw).expanduser()
    if not path.is_absolute():
        path = root / path
    resolved = path.resolve()
    if resolved != root and root not in resolved.parents:
        raise PersistenceError("pack path escapes the project root", "invalid_path")
    if not resolved.is_file():
        raise ReferenceError(f"reference pack was not found: {resolved}", "not_found")
    return resolved


def _resolve_pack_file(root: Path, pack_dir: Path, relative: str) -> Path:
    raw = relative.strip()
    if raw == "":
        raise ReferenceError("reference pack entry file path is required", "invalid_pack")
    if "://" in raw:
        raise ReferenceError(
            "reference file must be a local file path; URLs are not fetched",
            "invalid_request",
        )
    path = Path(raw)
    if not path.is_absolute():
        path = pack_dir / path
    resolved = path.resolve()
    if resolved != root and root not in resolved.parents:
        raise PersistenceError(
            f"reference file escapes the project root: {relative}",
            "invalid_path",
        )
    if not resolved.is_file():
        raise ReferenceError(
            f"reference file was not found: {relative}",
            "not_found",
        )
    return resolved


def _guess_media_type(path: Path, data: bytes) -> str:
    suffix = path.suffix.lower()
    if suffix in {".jpg", ".jpeg"}:
        return "image/jpeg"
    if suffix == ".webp":
        return "image/webp"
    if suffix in {".tif", ".tiff"}:
        return "image/tiff"
    if suffix == ".png" or data[:8] == _PNG_SIGNATURE:
        return "image/png"
    if suffix in {".svg"}:
        return "image/svg+xml"
    return "application/octet-stream"
