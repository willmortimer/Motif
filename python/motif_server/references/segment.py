"""``reference.segment`` operation: import, prepare, segment, publish mask.

Request JSON shape (OperationRequest):

```json
{
  "schemaVersion": 1,
  "projectId": "proj",
  "operation": "reference.segment",
  "inputs": [],
  "parameters": {
    "referencePath": "/absolute/or/relative/path.png",
    "kind": "generated-concept",
    "title": "optional title"
  },
  "profile": {
    "schemaVersion": 1,
    "id": "preview",
    "width": 32,
    "height": 32,
    "format": "png",
    "background": null,
    "renderer": "opencv",
    "rendererVersion": "4"
  }
}
```

``parameters.referencePath`` is required and must point at a local raster file.
URLs are rejected. Missing files fail with code ``reference_not_found``.

Component records (camelCase) returned in the receipt diagnostics and by the
library API:

- ``id``: string like ``c1``
- ``bounds``: ``{x, y, width, height}`` integers
- ``holeCount``: number of enclosed holes for an external component
- ``colorLabel``: Lab cluster label such as ``color-1``
- ``parent``: parent component id when this record is a hole; otherwise null
- ``maxDistance``: peak distance-transform value inside the component
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from motif_server.contracts.canonical import canonical_json, sha256_hex
from motif_server.contracts.models import ArtifactRef, OperationReceipt, ReferenceAsset
from motif_server.imaging.mask import encode_region_mask_png
from motif_server.imaging.prepare import prepare_image
from motif_server.imaging.segment import ComponentRecord, SceneRecord, segment_prepared
from motif_server.persistence.artifacts import publish_object
from motif_server.references.errors import ReferenceError
from motif_server.references.import_raster import ImportedReference, import_raster


@dataclass(frozen=True)
class ReferenceSegmentResult:
    receipt: OperationReceipt
    components: list[ComponentRecord]
    maskSha256: str
    reference: ImportedReference
    referenceAsset: ReferenceAsset
    scene: SceneRecord


def run_reference_segment(
    project_root: Path,
    request: dict[str, Any],
) -> ReferenceSegmentResult:
    """Execute ``reference.segment`` and publish the region-mask artifact."""
    started = time.perf_counter()
    parameters = request.get("parameters")
    if not isinstance(parameters, dict):
        raise ReferenceError("parameters object is required", "invalid_request")
    reference_path = parameters.get("referencePath")
    if not isinstance(reference_path, str) or reference_path.strip() == "":
        raise ReferenceError(
            "parameters.referencePath is required and must be a local file path",
            "invalid_request",
        )
    kind = parameters.get("kind", "generated-concept")
    if not isinstance(kind, str):
        kind = "generated-concept"
    title = parameters.get("title")
    if title is not None and not isinstance(title, str):
        title = None

    imported = import_raster(
        project_root,
        reference_path,
        kind=kind,
        title=title,
    )
    prepare_started = time.perf_counter()
    prepared = prepare_image(imported.bgra, has_icc_profile=imported.hasIccProfile)
    prepare_ms = (time.perf_counter() - prepare_started) * 1000.0

    segment_started = time.perf_counter()
    segmented = segment_prepared(prepared)
    segment_ms = (time.perf_counter() - segment_started) * 1000.0

    mask_bytes = encode_region_mask_png(segmented.region_mask_bgra)
    mask_published = publish_object(project_root, mask_bytes)

    component_dicts = [component.as_dict() for component in segmented.components]
    # Keep structured results out of inline image payloads; only hashes and
    # compact component records appear in the receipt.
    components_json = canonical_json(component_dicts)
    if len(components_json) > 1800:
        components_json = canonical_json(
            [
                {
                    "id": item["id"],
                    "bounds": item["bounds"],
                    "holeCount": item["holeCount"],
                    "colorLabel": item["colorLabel"],
                    "parent": item["parent"],
                }
                for item in component_dicts
            ]
        )

    reference_asset = ReferenceAsset.model_validate(
        {
            "schemaVersion": 1,
            "id": imported.id,
            "kind": imported.kind,
            "sha256": imported.sha256,
            "mediaType": imported.mediaType,
            "title": imported.title,
        }
    )
    input_ref = ArtifactRef(
        schemaVersion=1,
        id=imported.id,
        sha256=imported.sha256,
        mediaType=imported.mediaType,
        bytes=imported.byteSize,
    )
    mask_ref = ArtifactRef(
        schemaVersion=1,
        id=f"{imported.id}-region-mask",
        sha256=mask_published.sha256,
        mediaType="image/png",
        bytes=mask_published.byte_size,
    )
    request_hash = sha256_hex(canonical_json(request))
    total_ms = (time.perf_counter() - started) * 1000.0
    diagnostics = [
        f"referenceId={imported.id}",
        f"referenceSha256={imported.sha256}",
        f"size={imported.width}x{imported.height}",
        f"maskSha256={mask_published.sha256}",
        f"background={prepared.background_mode}",
        prepared.color_space_note,
        f"components={components_json}",
    ]
    receipt = OperationReceipt(
        schemaVersion=1,
        operation="reference.segment",
        requestHash=request_hash,
        cache="uncacheable",
        inputs=[input_ref],
        outputs=[mask_ref],
        implementation="motif_server.references.segment/opencv",
        timingsMs={
            "total": round(total_ms, 3),
            "prepare": round(prepare_ms, 3),
            "segment": round(segment_ms, 3),
        },
        diagnostics=diagnostics,
    )
    return ReferenceSegmentResult(
        receipt=receipt,
        components=segmented.components,
        maskSha256=mask_published.sha256,
        reference=imported,
        referenceAsset=reference_asset,
        scene=segmented.scene,
    )


def segment_local_file(
    project_root: Path,
    reference_path: Path | str,
    *,
    kind: str = "generated-concept",
    title: str | None = None,
) -> ReferenceSegmentResult:
    """Convenience wrapper used by tests; builds a minimal OperationRequest dict."""
    raw = reference_path if isinstance(reference_path, str) else str(reference_path)
    if "://" in raw:
        raise ReferenceError(
            "referencePath must be a local file path; URLs are not fetched",
            "invalid_request",
        )
    path = Path(raw)
    request = {
        "schemaVersion": 1,
        "projectId": "test",
        "operation": "reference.segment",
        "inputs": [],
        "parameters": {
            "referencePath": raw,
            "kind": kind,
            "title": title or path.stem,
        },
        "profile": {
            "schemaVersion": 1,
            "id": "segment",
            "width": 1,
            "height": 1,
            "format": "png",
            "background": None,
            "renderer": "opencv",
            "rendererVersion": "4",
        },
    }
    return run_reference_segment(project_root, request)
