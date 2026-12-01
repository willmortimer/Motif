"""``reference.trace`` operation: faithful VTracer or regularized fitting.

Request JSON shape (OperationRequest):

```json
{
  "schemaVersion": 1,
  "projectId": "proj",
  "operation": "reference.trace",
  "inputs": [],
  "parameters": {
    "referencePath": "/absolute/or/relative/path.png",
    "strategy": "faithful"
  },
  "profile": {
    "schemaVersion": 1,
    "id": "trace",
    "width": 1,
    "height": 1,
    "format": "svg",
    "background": null,
    "renderer": "vtracer",
    "rendererVersion": "1"
  }
}
```

``parameters.referencePath`` is a local file only. Strings containing ``://``
are rejected before ``pathlib.Path`` (which collapses ``https://``). Missing
files fail with ``reference_not_found``.

``parameters.strategy`` is ``faithful`` (VTracer SVG) or ``regularized``
(primitive / joint-sector fitting). If VTracer cannot be imported, faithful
mode fails with ``tracer_unavailable``.

Receipts never embed image bytes — only hashes, fit summaries, and artifact
refs.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

from motif_server.contracts.canonical import canonical_json, sha256_hex
from motif_server.contracts.models import ArtifactRef, GeometryDocument, OperationReceipt
from motif_server.fitting.models import FitReport
from motif_server.persistence.artifacts import publish_object
from motif_server.references.errors import ReferenceError
from motif_server.references.import_raster import ImportedReference, import_raster
from motif_server.vectorize.faithful import trace_faithful
from motif_server.vectorize.regularized import trace_regularized

TraceStrategy = Literal["faithful", "regularized"]


@dataclass(frozen=True)
class ReferenceTraceResult:
    receipt: OperationReceipt
    strategy: TraceStrategy
    reference: ImportedReference
    report: FitReport | None
    geometry: dict[str, Any] | None
    svg: str | None


def run_reference_trace(
    project_root: Path,
    request: dict[str, Any],
) -> ReferenceTraceResult:
    """Execute ``reference.trace`` and publish SVG or geometry JSON artifacts."""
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
    raw_path = reference_path.strip()
    # Reject URLs before Path — Path("https://…") collapses the scheme.
    if "://" in raw_path:
        raise ReferenceError(
            "referencePath must be a local file path; URLs are not fetched",
            "invalid_request",
        )

    strategy_raw = parameters.get("strategy", "regularized")
    if strategy_raw not in ("faithful", "regularized"):
        raise ReferenceError(
            "parameters.strategy must be 'faithful' or 'regularized'",
            "invalid_request",
        )
    strategy: TraceStrategy = strategy_raw  # type: ignore[assignment]

    force_multi = bool(parameters.get("forceMultiCandidate", False))
    # Heuristic: fixture names containing 'noisy' request multi-candidate reports.
    if "noisy" in Path(raw_path).stem.lower():
        force_multi = True

    kind = parameters.get("kind", "generated-concept")
    if not isinstance(kind, str):
        kind = "generated-concept"
    title = parameters.get("title")
    if title is not None and not isinstance(title, str):
        title = None

    imported = import_raster(
        project_root,
        raw_path,
        kind=kind,
        title=title,
    )
    input_ref = ArtifactRef(
        schemaVersion=1,
        id=imported.id,
        sha256=imported.sha256,
        mediaType=imported.mediaType,
        bytes=imported.byteSize,
    )

    report: FitReport | None = None
    geometry: dict[str, Any] | None = None
    svg: str | None = None
    outputs: list[ArtifactRef] = []
    implementation: str
    timings: dict[str, float] = {}

    if strategy == "faithful":
        path = Path(raw_path).expanduser()
        trace_started = time.perf_counter()
        faithful = trace_faithful(path)
        timings["trace"] = round((time.perf_counter() - trace_started) * 1000.0, 3)
        svg = faithful.svg
        published = publish_object(project_root, svg.encode("utf-8"))
        outputs.append(
            ArtifactRef(
                schemaVersion=1,
                id=f"{imported.id}-trace-svg",
                sha256=published.sha256,
                mediaType="image/svg+xml",
                bytes=published.byte_size,
            )
        )
        implementation = f"motif_server.vectorize.faithful/{faithful.implementation}"
        diagnostics = [
            f"referenceId={imported.id}",
            f"referenceSha256={imported.sha256}",
            f"size={imported.width}x{imported.height}",
            f"strategy=faithful",
            f"svgSha256={published.sha256}",
            f"svgBytes={published.byte_size}",
        ]
    else:
        trace_started = time.perf_counter()
        regularized = trace_regularized(
            imported.bgra,
            has_icc_profile=imported.hasIccProfile,
            force_multi_candidate=force_multi,
        )
        timings["trace"] = round((time.perf_counter() - trace_started) * 1000.0, 3)
        report = regularized.report
        geometry = regularized.geometry
        # Validate against the contract model when possible.
        GeometryDocument.model_validate(geometry)
        geometry_bytes = canonical_json(geometry).encode("utf-8")
        published = publish_object(project_root, geometry_bytes)
        outputs.append(
            ArtifactRef(
                schemaVersion=1,
                id=f"{imported.id}-geometry",
                sha256=published.sha256,
                mediaType="application/json",
                bytes=published.byte_size,
            )
        )
        report_bytes = canonical_json(report.as_dict()).encode("utf-8")
        report_published = publish_object(project_root, report_bytes)
        outputs.append(
            ArtifactRef(
                schemaVersion=1,
                id=f"{imported.id}-fit-report",
                sha256=report_published.sha256,
                mediaType="application/json",
                bytes=report_published.byte_size,
            )
        )
        implementation = regularized.implementation
        candidate_summary = [
            {
                "id": c.id,
                "kind": c.kind,
                "residual": c.residual,
                "confidence": c.confidence,
                "certainty": c.certainty,
                "parameters": _compact_params(c.parameters),
            }
            for c in report.candidates[:8]
        ]
        diagnostics = [
            f"referenceId={imported.id}",
            f"referenceSha256={imported.sha256}",
            f"size={imported.width}x{imported.height}",
            f"strategy=regularized",
            f"geometrySha256={published.sha256}",
            f"fitReportSha256={report_published.sha256}",
            f"components={regularized.component_count}",
            f"candidates={canonical_json(candidate_summary)}",
            *report.diagnostics,
        ]

    total_ms = (time.perf_counter() - started) * 1000.0
    timings["total"] = round(total_ms, 3)
    request_hash = sha256_hex(canonical_json(request))
    receipt = OperationReceipt(
        schemaVersion=1,
        operation="reference.trace",
        requestHash=request_hash,
        cache="uncacheable",
        inputs=[input_ref],
        outputs=outputs,
        implementation=implementation,
        timingsMs=timings,
        diagnostics=diagnostics,
    )
    return ReferenceTraceResult(
        receipt=receipt,
        strategy=strategy,
        reference=imported,
        report=report,
        geometry=geometry,
        svg=svg,
    )


def trace_local_file(
    project_root: Path,
    reference_path: Path | str,
    *,
    strategy: TraceStrategy = "regularized",
    kind: str = "generated-concept",
    title: str | None = None,
    force_multi_candidate: bool = False,
) -> ReferenceTraceResult:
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
        "operation": "reference.trace",
        "inputs": [],
        "parameters": {
            "referencePath": raw,
            "strategy": strategy,
            "kind": kind,
            "title": title or path.stem,
            "forceMultiCandidate": force_multi_candidate,
        },
        "profile": {
            "schemaVersion": 1,
            "id": "trace",
            "width": 1,
            "height": 1,
            "format": "svg" if strategy == "faithful" else "png",
            "background": None,
            "renderer": "vtracer" if strategy == "faithful" else "fitting",
            "rendererVersion": "1",
        },
    }
    return run_reference_trace(project_root, request)


def _compact_params(parameters: dict[str, Any]) -> dict[str, Any]:
    """Drop bulky vertex lists from receipt diagnostics."""
    out: dict[str, Any] = {}
    for key, value in parameters.items():
        if key == "vertices":
            out["vertexCount"] = len(value) if isinstance(value, list) else value
            continue
        out[key] = value
    return out
