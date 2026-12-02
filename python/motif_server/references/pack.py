"""Load a simple YAML reference pack and register existing files.

No PyYAML dependency: only the small subset Motif packs use
(id / identity / brief / references list with id, file, role, importance,
preserve). Relationships between images are never inferred.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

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
    """Parse a pack YAML inside the project and register each file that exists.

    Missing files are skipped. Registered rows are always ``kind=original``.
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
        if file_path is None:
            continue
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
    """Parse the Motif reference-pack YAML subset into a plain dict."""
    lines = text.splitlines()
    data: dict[str, Any] = {"references": []}
    i = 0
    while i < len(lines):
        raw = lines[i]
        stripped = raw.strip()
        i += 1
        if not stripped or stripped.startswith("#"):
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        if indent != 0:
            raise ReferenceError(
                f"unexpected indentation in reference pack: {raw!r}",
                "invalid_pack",
            )
        if stripped == "references:":
            entries, i = _parse_references_list(lines, i)
            data["references"] = entries
            continue
        key, value = _parse_key_value(stripped)
        if key in {"id", "identity", "brief"}:
            data[key] = value
            continue
        raise ReferenceError(f"unknown reference pack field {key!r}", "invalid_pack")

    for required in ("id", "identity", "brief"):
        if required not in data or not isinstance(data[required], str) or data[required] == "":
            raise ReferenceError(
                f"reference pack is missing {required}",
                "invalid_pack",
            )
    if not isinstance(data["references"], list):
        raise ReferenceError("references must be a list", "invalid_pack")
    return data


def _parse_references_list(lines: list[str], start: int) -> tuple[list[dict[str, Any]], int]:
    entries: list[dict[str, Any]] = []
    i = start
    current: dict[str, Any] | None = None
    while i < len(lines):
        raw = lines[i]
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            i += 1
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        if indent == 0:
            break
        if stripped.startswith("- "):
            if current is not None:
                entries.append(_finalize_entry(current))
            current = {}
            rest = stripped[2:].strip()
            if rest:
                key, value = _parse_key_value(rest)
                _assign_entry_field(current, key, value)
            i += 1
            continue
        if current is None:
            raise ReferenceError("reference list item is missing '- '", "invalid_pack")
        if indent >= 4 and stripped == "preserve:":
            preserve, i = _parse_string_list(lines, i + 1, min_indent=6)
            current["preserve"] = preserve
            continue
        if indent >= 2:
            key, value = _parse_key_value(stripped)
            _assign_entry_field(current, key, value)
            i += 1
            continue
        raise ReferenceError(f"invalid reference pack line: {raw!r}", "invalid_pack")
    if current is not None:
        entries.append(_finalize_entry(current))
    return entries, i


def _parse_string_list(
    lines: list[str], start: int, *, min_indent: int
) -> tuple[list[str], int]:
    values: list[str] = []
    i = start
    while i < len(lines):
        raw = lines[i]
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            i += 1
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        if indent < min_indent:
            break
        if not stripped.startswith("- "):
            raise ReferenceError(f"expected list item, got {raw!r}", "invalid_pack")
        values.append(_unquote(stripped[2:].strip()))
        i += 1
    return values, i


def _finalize_entry(entry: dict[str, Any]) -> dict[str, Any]:
    for required in ("id", "file", "role", "importance"):
        if required not in entry or not isinstance(entry[required], str) or entry[required] == "":
            raise ReferenceError(
                f"reference pack entry is missing {required}",
                "invalid_pack",
            )
    entry.setdefault("preserve", [])
    if not isinstance(entry["preserve"], list):
        raise ReferenceError("preserve must be a list of strings", "invalid_pack")
    return entry


def _assign_entry_field(entry: dict[str, Any], key: str, value: str) -> None:
    if key not in {"id", "file", "role", "importance"}:
        raise ReferenceError(f"unknown reference entry field {key!r}", "invalid_pack")
    entry[key] = value


def _parse_key_value(line: str) -> tuple[str, str]:
    if ":" not in line:
        raise ReferenceError(f"expected key: value, got {line!r}", "invalid_pack")
    key, raw_value = line.split(":", 1)
    key = key.strip()
    if key == "":
        raise ReferenceError(f"empty key in {line!r}", "invalid_pack")
    return key, _unquote(raw_value.strip())


def _unquote(value: str) -> str:
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        return value[1:-1]
    return value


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


def _resolve_pack_file(root: Path, pack_dir: Path, relative: str) -> Path | None:
    raw = relative.strip()
    if raw == "" or "://" in raw:
        return None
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
        return None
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
