"""``study.generate``: one reconstruction study from raster → design module.

Stages (artifact edges, no image bytes in the study record):

import → prepare → segment → trace → infer → construct → inspect → evaluate → adopt → publish

Adopt writes ``examples/logo-reconstruction/designs/adopted-mark.design.ts``
relative to ``project_root``. When ``promote`` is false (default), an existing
file yields ``already_adopted`` and is not overwritten.
"""

from __future__ import annotations

import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from motif_server.contracts.canonical import canonical_json, sha256_hex
from motif_server.contracts.models import ArtifactRef, OperationReceipt
from motif_server.persistence.artifacts import publish_object
from motif_server.reconstruction.adopt import build_adopted_design_source
from motif_server.reconstruction.errors import ReconstructionError
from motif_server.references.errors import ReferenceError
from motif_server.references.segment import segment_local_file
from motif_server.references.trace import trace_local_file

STAGES: tuple[str, ...] = (
    "import",
    "prepare",
    "segment",
    "trace",
    "infer",
    "construct",
    "inspect",
    "evaluate",
    "adopt",
    "publish",
)

ADOPTED_DESIGN_RELATIVE = Path("examples/logo-reconstruction/designs/adopted-mark.design.ts")


@dataclass(frozen=True)
class StudyResult:
    """Outcome of ``run_study``. ``source`` is the adopted design TypeScript."""

    source: str
    record: dict[str, Any]
    receipt: OperationReceipt
    designPath: Path
    alreadyAdopted: bool
    stages: tuple[str, ...]


def run_study(
    project_root: Path,
    reference_path: Path | str,
    *,
    promote: bool = False,
) -> StudyResult:
    """Run the reconstruction stages and return the adopted design source result.

    When ``promote`` is false and the adopted module already exists, the file is
    left unchanged, ``alreadyAdopted`` is true, and ``source`` is the existing
    file contents. The job API (``run_study_generate``) turns that into error
    code ``already_adopted``.
    """
    raw = reference_path if isinstance(reference_path, str) else str(reference_path)
    if "://" in raw:
        raise ReconstructionError(
            "referencePath must be a local file path; URLs are not fetched",
            "invalid_request",
        )
    request = {
        "schemaVersion": 1,
        "projectId": "study",
        "operation": "study.generate",
        "inputs": [],
        "parameters": {
            "referencePath": raw,
            "promote": promote,
        },
        "profile": {
            "schemaVersion": 1,
            "id": "study",
            "width": 1,
            "height": 1,
            "format": "svg",
            "background": None,
            "renderer": "reconstruction",
            "rendererVersion": "1",
        },
    }
    return _execute_study(project_root, request)


def run_study_generate(
    project_root: Path,
    request: dict[str, Any],
) -> StudyResult:
    """Execute ``study.generate`` for the job runner. Raises on ``already_adopted``."""
    result = _execute_study(project_root, request)
    if result.alreadyAdopted:
        raise ReconstructionError(
            "adopted design already exists; pass promote=true to overwrite",
            "already_adopted",
        )
    return result


def _execute_study(
    project_root: Path,
    request: dict[str, Any],
) -> StudyResult:
    started = time.perf_counter()
    parameters = request.get("parameters")
    if not isinstance(parameters, dict):
        raise ReconstructionError("parameters object is required", "invalid_request")

    reference_path = parameters.get("referencePath")
    if not isinstance(reference_path, str) or reference_path.strip() == "":
        raise ReconstructionError(
            "parameters.referencePath is required and must be a local file path",
            "invalid_request",
        )
    raw_path = reference_path.strip()
    # Reject URLs before Path — Path("https://…") collapses the scheme.
    if "://" in raw_path:
        raise ReconstructionError(
            "referencePath must be a local file path; URLs are not fetched",
            "invalid_request",
        )

    promote = bool(parameters.get("promote", False))
    design_path = _resolve_adopted_path(project_root)
    try:
        design_rel = design_path.relative_to(project_root).as_posix()
    except ValueError:
        design_rel = ADOPTED_DESIGN_RELATIVE.as_posix()

    stage_entries: list[dict[str, Any]] = []
    artifact_sha256s: dict[str, str] = {}

    try:
        segment_result = segment_local_file(project_root, raw_path)
        trace_result = trace_local_file(
            project_root,
            raw_path,
            strategy="regularized",
        )
    except ReferenceError as exc:
        raise ReconstructionError(exc.message, exc.code) from exc

    imported = segment_result.reference
    artifact_sha256s["import"] = imported.sha256
    stage_entries.append(_stage("import", imported.sha256, notes=["raster"]))

    prepare_note = {
        "size": [imported.width, imported.height],
        "mediaType": imported.mediaType,
    }
    prepare_sha = sha256_hex(canonical_json(prepare_note))
    artifact_sha256s["prepare"] = prepare_sha
    stage_entries.append(_stage("prepare", prepare_sha, notes=["metadata-only"]))

    artifact_sha256s["segment"] = segment_result.maskSha256
    stage_entries.append(
        _stage(
            "segment",
            segment_result.maskSha256,
            notes=[f"components={len(segment_result.components)}"],
        )
    )

    geometry_sha = ""
    report_sha = ""
    for output in trace_result.receipt.outputs:
        if output.id.endswith("-geometry"):
            geometry_sha = output.sha256
        elif output.id.endswith("-fit-report"):
            report_sha = output.sha256
    if not geometry_sha and trace_result.geometry is not None:
        geometry_sha = sha256_hex(canonical_json(trace_result.geometry))
    if not report_sha and trace_result.report is not None:
        report_sha = sha256_hex(canonical_json(trace_result.report.as_dict()))

    artifact_sha256s["trace"] = geometry_sha or report_sha
    stage_entries.append(
        _stage(
            "trace",
            geometry_sha or report_sha,
            notes=[
                "strategy=regularized",
                f"fitReportSha256={report_sha}" if report_sha else "fitReportSha256=",
            ],
        )
    )

    best = trace_result.report.best if trace_result.report is not None else None
    candidate_dict = best.as_dict() if best is not None else None
    infer_payload = {
        "candidateId": best.id if best else None,
        "kind": best.kind if best else None,
        "confidence": best.confidence if best else None,
        "certainty": best.certainty if best else None,
        "residual": best.residual if best else None,
    }
    infer_sha = sha256_hex(canonical_json(infer_payload))
    artifact_sha256s["infer"] = infer_sha
    stage_entries.append(_stage("infer", infer_sha, notes=[f"kind={infer_payload['kind']}"]))

    canvas = max(imported.width, imported.height, 1)
    constructed = build_adopted_design_source(
        candidate=candidate_dict,
        geometry=trace_result.geometry,
        design_id="adopted-mark",
        canvas=canvas if canvas <= 1024 else 256,
    )
    construct_sha = sha256_hex(constructed)
    artifact_sha256s["construct"] = construct_sha
    stage_entries.append(_stage("construct", construct_sha, notes=["design-source"]))

    inspect_payload = {
        "bounds": (trace_result.geometry or {}).get("bounds"),
        "pathCount": len((trace_result.geometry or {}).get("paths") or []),
        "residual": best.residual if best else None,
        "certainty": best.certainty if best else None,
    }
    inspect_sha = sha256_hex(canonical_json(inspect_payload))
    artifact_sha256s["inspect"] = inspect_sha
    stage_entries.append(_stage("inspect", inspect_sha, notes=["measurements"]))

    evaluate_payload = {
        "confidence": best.confidence if best else 0.0,
        "certainty": best.certainty if best else "unavailable",
        "accepted": best is not None,
    }
    evaluate_sha = sha256_hex(canonical_json(evaluate_payload))
    artifact_sha256s["evaluate"] = evaluate_sha
    stage_entries.append(
        _stage(
            "evaluate",
            evaluate_sha,
            notes=[f"accepted={evaluate_payload['accepted']}"],
        )
    )

    already_adopted = False
    if design_path.is_file() and not promote:
        source = design_path.read_text(encoding="utf-8")
        already_adopted = True
        adopt_notes = ["already_adopted", "not-overwritten"]
    else:
        design_path.parent.mkdir(parents=True, exist_ok=True)
        design_path.write_text(constructed, encoding="utf-8")
        source = constructed
        adopt_notes = ["promoted" if promote else "created", design_rel]

    adopt_sha = sha256_hex(source)
    artifact_sha256s["adopt"] = adopt_sha
    stage_entries.append(_stage("adopt", adopt_sha, notes=adopt_notes))

    study_id = f"study_{uuid.uuid4().hex[:12]}"
    pre_publish: dict[str, Any] = {
        "schemaVersion": 1,
        "id": study_id,
        "stages": list(STAGES),
        "stageRecords": list(stage_entries),
        "artifactSha256s": dict(artifact_sha256s),
        "referenceSha256": imported.sha256,
        "promote": promote,
        "alreadyAdopted": already_adopted,
        "designPath": design_rel,
        "candidate": {
            "id": best.id if best else None,
            "kind": best.kind if best else None,
            "confidence": best.confidence if best else None,
            "certainty": best.certainty if best else None,
            "residual": best.residual if best else None,
        },
    }
    # Hash/publish the pre-publish record, then attach the publish stage edge.
    # Study record never embeds image bytes — only hashes and stage names.
    pre_bytes = canonical_json(pre_publish).encode("utf-8")
    final_published = publish_object(project_root, pre_bytes)
    artifact_sha256s["publish"] = final_published.sha256
    stage_entries.append(
        _stage("publish", final_published.sha256, notes=["study-record"])
    )
    record: dict[str, Any] = {
        **pre_publish,
        "stages": [entry["name"] for entry in stage_entries],
        "stageRecords": list(stage_entries),
        "artifactSha256s": dict(artifact_sha256s),
        "studyRecordSha256": final_published.sha256,
    }

    input_ref = ArtifactRef(
        schemaVersion=1,
        id=imported.id,
        sha256=imported.sha256,
        mediaType=imported.mediaType,
        bytes=imported.byteSize,
    )
    study_ref = ArtifactRef(
        schemaVersion=1,
        id=study_id,
        sha256=final_published.sha256,
        mediaType="application/json",
        bytes=final_published.byte_size,
    )
    design_ref = ArtifactRef(
        schemaVersion=1,
        id="adopted-mark",
        sha256=artifact_sha256s["adopt"],
        mediaType="text/plain",
        bytes=len(source.encode("utf-8")),
    )
    total_ms = (time.perf_counter() - started) * 1000.0
    request_hash = sha256_hex(canonical_json(request))
    diagnostics = [
        f"studyId={study_id}",
        f"referenceSha256={imported.sha256}",
        f"stages={','.join(record['stages'])}",
        f"studySha256={final_published.sha256}",
        f"adoptSha256={artifact_sha256s['adopt']}",
        f"alreadyAdopted={already_adopted}",
        f"promote={promote}",
        f"designPath={design_rel}",
    ]
    receipt = OperationReceipt(
        schemaVersion=1,
        operation="study.generate",
        requestHash=request_hash,
        cache="uncacheable",
        inputs=[input_ref],
        outputs=[study_ref, design_ref],
        implementation="motif_server.reconstruction/study",
        timingsMs={"total": round(total_ms, 3)},
        diagnostics=diagnostics,
    )

    return StudyResult(
        source=source,
        record=record,
        receipt=receipt,
        designPath=design_path,
        alreadyAdopted=already_adopted,
        stages=tuple(record["stages"]),
    )


def _resolve_adopted_path(project_root: Path) -> Path:
    """Place the adopted module under the documented example-relative path.

    When ``project_root`` is already ``examples/logo-reconstruction`` (or any
    Motif project whose ``designs/`` folder is the adopt target), write directly
    to ``designs/adopted-mark.design.ts``. Otherwise nest under
    ``examples/logo-reconstruction/…`` relative to ``project_root`` (tests and
    monorepo roots).
    """
    local = project_root / "designs" / "adopted-mark.design.ts"
    if project_root.name == "logo-reconstruction":
        return local
    if (project_root / "motif.config.ts").is_file() and (project_root / "designs").is_dir():
        # Example package used as the Motif project root.
        if not (project_root / "examples").is_dir():
            return local
    return project_root / ADOPTED_DESIGN_RELATIVE


def _stage(name: str, sha256: str, *, notes: list[str] | None = None) -> dict[str, Any]:
    return {
        "name": name,
        "sha256": sha256,
        "notes": list(notes or []),
    }
