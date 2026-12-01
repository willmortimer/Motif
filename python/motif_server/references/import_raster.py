"""Copy a local raster into the content-addressed object store."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from motif_server.imaging.prepare import decode_raster_bytes
from motif_server.persistence.artifacts import PublishedObject, publish_object
from motif_server.references.errors import ReferenceError

_KIND_DEFAULT = "generated-concept"
_ALLOWED_KINDS = frozenset(
    {
        "generated-concept",
        "existing-artwork",
        "style",
        "technical",
        "product-context",
        "rejected",
    }
)


@dataclass(frozen=True)
class ImportedReference:
    id: str
    sha256: str
    width: int
    height: int
    mediaType: str
    title: str
    kind: str
    byteSize: int
    relativePath: str
    hasIccProfile: bool
    published: PublishedObject
    bgra: np.ndarray


def import_raster(
    project_root: Path,
    reference_path: str | Path,
    *,
    kind: str = _KIND_DEFAULT,
    title: str | None = None,
) -> ImportedReference:
    """Import a raster from a local file path only. Never fetches URLs."""
    raw = str(reference_path).strip()
    if raw == "":
        raise ReferenceError("parameters.referencePath is required", "invalid_request")
    if "://" in raw:
        raise ReferenceError(
            "referencePath must be a local file path; URLs are not fetched",
            "invalid_request",
        )
    path = Path(raw).expanduser()
    if not path.is_file():
        raise ReferenceError(
            f"reference file was not found: {path}",
            "reference_not_found",
        )
    try:
        data = path.read_bytes()
    except OSError as exc:
        raise ReferenceError(f"reference file could not be read: {exc}", "invalid_path") from exc

    try:
        bgra, has_icc = decode_raster_bytes(data)
    except ValueError as exc:
        raise ReferenceError(str(exc), "invalid_raster") from exc

    media_type = _guess_media_type(path, data)
    published = publish_object(project_root, data)
    ref_id = f"ref_{uuid.uuid4().hex[:12]}"
    resolved_kind = kind if kind in _ALLOWED_KINDS else _KIND_DEFAULT
    resolved_title = title if title and title.strip() else path.stem
    height, width = int(bgra.shape[0]), int(bgra.shape[1])
    return ImportedReference(
        id=ref_id,
        sha256=published.sha256,
        width=width,
        height=height,
        mediaType=media_type,
        title=resolved_title,
        kind=resolved_kind,
        byteSize=published.byte_size,
        relativePath=published.relative_path,
        hasIccProfile=has_icc,
        published=published,
        bgra=bgra,
    )


def _guess_media_type(path: Path, data: bytes) -> str:
    suffix = path.suffix.lower()
    if suffix in {".jpg", ".jpeg"}:
        return "image/jpeg"
    if suffix == ".webp":
        return "image/webp"
    if suffix in {".tif", ".tiff"}:
        return "image/tiff"
    if suffix == ".png" or data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    # Probe via OpenCV encode path when extension is missing.
    array = np.frombuffer(data, dtype=np.uint8)
    decoded = cv2.imdecode(array, cv2.IMREAD_UNCHANGED)
    if decoded is None:
        raise ReferenceError("reference bytes are not a supported raster", "invalid_raster")
    return "application/octet-stream"
