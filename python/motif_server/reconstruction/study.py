"""Reconstruction study operations.

Operations are separate by design:

- ``study.generate`` — immutable candidate artifacts only (SVG, measurements,
  provenance). Never creates or modifies a ``.design.ts`` module.
- ``study.evaluate`` — record measurements for one candidate; no source write.
- ``study.select`` — record a preference for a candidate id; no source write.
- ``study.adopt`` — write a design module only with an explicit destination
  path; when the file exists, require a matching ``expectedSourceDigest``.
- ``study.promote`` — mark a revision approved on the study receipt; does not
  adopt by itself.
"""

from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from motif_server.contracts.canonical import canonical_json, sha256_hex
from motif_server.contracts.models import ArtifactRef, OperationReceipt
from motif_server.fitting.relationships import hypotheses_from_fit_candidates
from motif_server.persistence.artifacts import publish_object
from motif_server.persistence.layout import motif_directory
from motif_server.reconstruction.adopt import (
    build_adopted_design_source,
    build_candidate_svg,
)
from motif_server.reconstruction.errors import ReconstructionError
from motif_server.references.errors import ReferenceError
from motif_server.references.segment import segment_local_file
from motif_server.references.trace import trace_local_file

GENERATE_STAGES: tuple[str, ...] = (
    "import",
    "prepare",
    "segment",
    "trace",
    "infer",
    "construct",
    "inspect",
    "publish",
)

# Back-compat alias used by tests / exports.
STAGES = GENERATE_STAGES

ADOPTED_DESIGN_RELATIVE = Path("examples/logo-reconstruction/designs/adopted-mark.design.ts")


@dataclass(frozen=True)
class StudyResult:
    """Outcome of ``study.generate``. No design module path is written."""

    studyId: str
    record: dict[str, Any]
    receipt: OperationReceipt
    stages: tuple[str, ...]
    candidates: tuple[dict[str, Any], ...]


@dataclass(frozen=True)
class StudyMutationResult:
    """Outcome of evaluate / select / promote (receipt updated, no design write)."""

    studyId: str
    record: dict[str, Any]
    receipt: OperationReceipt


@dataclass(frozen=True)
class AdoptResult:
    """Outcome of ``study.adopt`` — the only operation that writes a design module."""

    studyId: str
    source: str
    designPath: Path
    record: dict[str, Any]
    receipt: OperationReceipt
    sourceDigest: str


def run_study(
    project_root: Path,
    reference_path: Path | str,
    *,
    component_id: str | None = None,
    reference_id: str | None = None,
) -> StudyResult:
    """Run ``study.generate`` for a local reference raster (library convenience)."""
    raw = reference_path if isinstance(reference_path, str) else str(reference_path)
    if "://" in raw:
        raise ReconstructionError(
            "referencePath must be a local file path; URLs are not fetched",
            "invalid_request",
        )
    parameters: dict[str, Any] = {"referencePath": raw}
    if component_id is not None:
        parameters["componentId"] = component_id
    if reference_id is not None:
        parameters["referenceId"] = reference_id
    request = {
        "schemaVersion": 1,
        "projectId": "study",
        "operation": "study.generate",
        "inputs": [],
        "parameters": parameters,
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
    return run_study_generate(project_root, request)


def run_study_generate(
    project_root: Path,
    request: dict[str, Any],
) -> StudyResult:
    """Execute ``study.generate`` — candidates only; never writes ``.design.ts``."""
    return _execute_generate(project_root, request)


def run_study_evaluate(
    project_root: Path,
    *,
    study_id: str,
    candidate_id: str,
) -> StudyMutationResult:
    """Record measurements for one candidate. Does not write design source."""
    started = time.perf_counter()
    record = _load_study_record(project_root, study_id)
    candidate = _require_candidate(record, candidate_id)
    measurements = {
        "candidateId": candidate_id,
        "kind": candidate.get("kind"),
        "residual": candidate.get("residual"),
        "confidence": candidate.get("confidence"),
        "certainty": candidate.get("certainty"),
        "selectionLoss": candidate.get("selectionLoss"),
        "svgSha256": candidate.get("svgSha256"),
        "measurementsSha256": candidate.get("measurementsSha256"),
    }
    published = publish_object(project_root, canonical_json(measurements).encode("utf-8"))
    evaluations = dict(record.get("evaluations") or {})
    evaluations[candidate_id] = {
        "sha256": published.sha256,
        "measurements": measurements,
    }
    record["evaluations"] = evaluations
    record = _touch_study_record(project_root, record)
    receipt = _mutation_receipt(
        project_root,
        operation="study.evaluate",
        study_id=study_id,
        record=record,
        started=started,
        diagnostics=[
            f"studyId={study_id}",
            f"candidateId={candidate_id}",
            f"evaluationSha256={published.sha256}",
        ],
        output_id=f"{study_id}-evaluate-{candidate_id}",
        output_sha=published.sha256,
        output_bytes=published.byte_size,
        media_type="application/json",
    )
    return StudyMutationResult(studyId=study_id, record=record, receipt=receipt)


def run_study_select(
    project_root: Path,
    *,
    study_id: str,
    candidate_id: str,
) -> StudyMutationResult:
    """Record a preference for a candidate id. Does not write design source."""
    started = time.perf_counter()
    record = _load_study_record(project_root, study_id)
    _require_candidate(record, candidate_id)
    selection = {
        "candidateId": candidate_id,
        "selected": True,
    }
    published = publish_object(project_root, canonical_json(selection).encode("utf-8"))
    record["selectedCandidateId"] = candidate_id
    record["selection"] = {"sha256": published.sha256, **selection}
    record = _touch_study_record(project_root, record)
    receipt = _mutation_receipt(
        project_root,
        operation="study.select",
        study_id=study_id,
        record=record,
        started=started,
        diagnostics=[
            f"studyId={study_id}",
            f"candidateId={candidate_id}",
            f"selectionSha256={published.sha256}",
        ],
        output_id=f"{study_id}-select",
        output_sha=published.sha256,
        output_bytes=published.byte_size,
        media_type="application/json",
    )
    return StudyMutationResult(studyId=study_id, record=record, receipt=receipt)


def run_study_adopt(
    project_root: Path,
    *,
    study_id: str,
    candidate_id: str,
    destination: Path | str,
    expected_source_digest: str | None = None,
) -> AdoptResult:
    """Write a design module to an explicit path. Never called by generate.

    When ``destination`` already exists, ``expected_source_digest`` must match
    the current file sha256 or the write is refused.
    """
    started = time.perf_counter()
    record = _load_study_record(project_root, study_id)
    candidate = _require_candidate(record, candidate_id)

    dest_raw = destination if isinstance(destination, str) else str(destination)
    if "://" in dest_raw:
        raise ReconstructionError(
            "destination must be a local file path; URLs are not written",
            "invalid_request",
        )
    design_path = _resolve_destination(project_root, dest_raw)

    if design_path.is_file():
        if not isinstance(expected_source_digest, str) or expected_source_digest.strip() == "":
            raise ReconstructionError(
                "expectedSourceDigest is required when the destination already exists",
                "invalid_request",
            )
        existing = design_path.read_text(encoding="utf-8")
        actual = sha256_hex(existing)
        expected = expected_source_digest.strip().lower()
        if actual != expected:
            raise ReconstructionError(
                "destination source digest does not match expectedSourceDigest",
                "digest_mismatch",
            )

    canvas = int(record.get("canvas") or 256)
    design_id = design_path.stem.replace(".design", "") or "adopted-mark"
    # Prefer the rich candidate payload stored at generate time.
    candidate_payload = candidate.get("fit") if isinstance(candidate.get("fit"), dict) else candidate
    geometry = candidate.get("geometry") if isinstance(candidate.get("geometry"), dict) else None
    source = build_adopted_design_source(
        candidate=candidate_payload,
        geometry=geometry,
        design_id=design_id,
        canvas=canvas,
    )
    source_digest = sha256_hex(source)
    design_path.parent.mkdir(parents=True, exist_ok=True)
    design_path.write_text(source, encoding="utf-8")

    try:
        design_rel = design_path.relative_to(project_root.resolve()).as_posix()
    except ValueError:
        design_rel = design_path.as_posix()

    adoption = {
        "candidateId": candidate_id,
        "designPath": design_rel,
        "sourceDigest": source_digest,
    }
    published = publish_object(project_root, source.encode("utf-8"))
    record["adoption"] = {**adoption, "artifactSha256": published.sha256}
    record = _touch_study_record(project_root, record)

    receipt = _mutation_receipt(
        project_root,
        operation="study.adopt",
        study_id=study_id,
        record=record,
        started=started,
        diagnostics=[
            f"studyId={study_id}",
            f"candidateId={candidate_id}",
            f"designPath={design_rel}",
            f"sourceDigest={source_digest}",
        ],
        output_id=design_id,
        output_sha=published.sha256,
        output_bytes=published.byte_size,
        media_type="text/plain",
    )
    return AdoptResult(
        studyId=study_id,
        source=source,
        designPath=design_path,
        record=record,
        receipt=receipt,
        sourceDigest=source_digest,
    )


def run_study_promote(
    project_root: Path,
    *,
    study_id: str,
    candidate_id: str,
    revision_digest: str | None = None,
) -> StudyMutationResult:
    """Mark a revision approved on the study receipt. Does not adopt."""
    started = time.perf_counter()
    record = _load_study_record(project_root, study_id)
    _require_candidate(record, candidate_id)
    promotion = {
        "candidateId": candidate_id,
        "status": "approved",
        "revisionDigest": revision_digest,
    }
    published = publish_object(project_root, canonical_json(promotion).encode("utf-8"))
    record["promotion"] = {**promotion, "sha256": published.sha256}
    record = _touch_study_record(project_root, record)
    receipt = _mutation_receipt(
        project_root,
        operation="study.promote",
        study_id=study_id,
        record=record,
        started=started,
        diagnostics=[
            f"studyId={study_id}",
            f"candidateId={candidate_id}",
            f"status=approved",
            f"promotionSha256={published.sha256}",
        ],
        output_id=f"{study_id}-promote",
        output_sha=published.sha256,
        output_bytes=published.byte_size,
        media_type="application/json",
    )
    return StudyMutationResult(studyId=study_id, record=record, receipt=receipt)


def _execute_generate(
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

    component_id = parameters.get("componentId")
    if component_id is not None and (
        not isinstance(component_id, str) or component_id.strip() == ""
    ):
        raise ReconstructionError(
            "parameters.componentId must be a non-empty string when provided",
            "invalid_request",
        )
    if isinstance(component_id, str):
        component_id = component_id.strip()

    reference_id = parameters.get("referenceId")
    if reference_id is not None and (
        not isinstance(reference_id, str) or reference_id.strip() == ""
    ):
        raise ReconstructionError(
            "parameters.referenceId must be a non-empty string when provided",
            "invalid_request",
        )
    if isinstance(reference_id, str):
        reference_id = reference_id.strip()

    stage_entries: list[dict[str, Any]] = []
    artifact_sha256s: dict[str, str] = {}
    output_refs: list[ArtifactRef] = []

    try:
        segment_result = segment_local_file(project_root, raw_path)
        trace_result = trace_local_file(
            project_root,
            raw_path,
            strategy="regularized",
        )
    except ReferenceError as exc:
        raise ReconstructionError(exc.message, exc.code) from exc

    if component_id is not None:
        known = {c.id for c in segment_result.components}
        if component_id not in known:
            raise ReconstructionError(
                f"componentId {component_id!r} was not found in the segmented scene",
                "component_not_found",
            )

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

    fit_candidates = list(trace_result.report.candidates) if trace_result.report else []
    if component_id is not None:
        fit_candidates = [
            c for c in fit_candidates if _candidate_matches_component(c.as_dict(), component_id)
        ]
        if not fit_candidates:
            raise ReconstructionError(
                f"no fit candidates matched componentId {component_id!r}",
                "candidate_not_found",
            )

    # Relationship hypotheses are always unadopted; study.adopt never flips them.
    relationship_doc = hypotheses_from_fit_candidates(fit_candidates)
    relationship_payload = relationship_doc.model_dump(mode="json")
    hypothesis_ids = [str(h.id) for h in relationship_doc.hypotheses]
    infer_payload = {
        "componentId": component_id,
        "candidateCount": len(fit_candidates),
        "candidateIds": [c.id for c in fit_candidates],
        "relationshipHypotheses": relationship_payload,
    }
    infer_sha = sha256_hex(canonical_json(infer_payload))
    artifact_sha256s["infer"] = infer_sha
    infer_notes = [
        f"candidates={len(fit_candidates)}",
        f"hypotheses={len(hypothesis_ids)}",
    ]
    if hypothesis_ids:
        infer_notes.append(f"hypothesisIds={','.join(hypothesis_ids)}")
    stage_entries.append(_stage("infer", infer_sha, notes=infer_notes))

    canvas = max(imported.width, imported.height, 1)
    if canvas > 1024:
        canvas = 256

    study_id = f"study_{uuid.uuid4().hex[:12]}"
    candidate_entries: list[dict[str, Any]] = []
    for fit in fit_candidates:
        fit_dict = fit.as_dict()
        svg = build_candidate_svg(
            candidate=fit_dict,
            geometry=fit.geometry,
            canvas=canvas,
        )
        measurements = {
            "id": fit.id,
            "kind": fit.kind,
            "residual": fit.residual,
            "confidence": fit.confidence,
            "certainty": fit.certainty,
            "selectionLoss": fit.selectionLoss,
            "parameters": _public_fit_params(fit.parameters),
        }
        provenance = {
            "studyId": study_id,
            "referenceSha256": imported.sha256,
            "componentId": component_id,
            "candidateId": fit.id,
            "kind": fit.kind,
            "scope": "component" if component_id else "scene",
        }
        svg_pub = publish_object(project_root, svg.encode("utf-8"))
        meas_pub = publish_object(project_root, canonical_json(measurements).encode("utf-8"))
        prov_pub = publish_object(project_root, canonical_json(provenance).encode("utf-8"))
        geom_pub = publish_object(project_root, canonical_json(fit.geometry).encode("utf-8"))

        entry = {
            "id": fit.id,
            "kind": fit.kind,
            "residual": fit.residual,
            "confidence": fit.confidence,
            "certainty": fit.certainty,
            "selectionLoss": fit.selectionLoss,
            "svgSha256": svg_pub.sha256,
            "measurementsSha256": meas_pub.sha256,
            "provenanceSha256": prov_pub.sha256,
            "geometrySha256": geom_pub.sha256,
            "fit": fit_dict,
            "geometry": fit.geometry,
        }
        candidate_entries.append(entry)
        for suffix, pub, media in (
            ("svg", svg_pub, "image/svg+xml"),
            ("measurements", meas_pub, "application/json"),
            ("provenance", prov_pub, "application/json"),
            ("geometry", geom_pub, "application/json"),
        ):
            output_refs.append(
                ArtifactRef(
                    schemaVersion=1,
                    id=f"{study_id}-{fit.id}-{suffix}",
                    sha256=pub.sha256,
                    mediaType=media,
                    bytes=pub.byte_size,
                )
            )

    construct_payload = {
        "candidateCount": len(candidate_entries),
        "candidateIds": [c["id"] for c in candidate_entries],
        "svgSha256s": [c["svgSha256"] for c in candidate_entries],
    }
    construct_sha = sha256_hex(canonical_json(construct_payload))
    artifact_sha256s["construct"] = construct_sha
    stage_entries.append(
        _stage(
            "construct",
            construct_sha,
            notes=[f"candidates={len(candidate_entries)}", "svg+measurements+provenance"],
        )
    )

    inspect_payload = {
        "candidateCount": len(candidate_entries),
        "bounds": [
            (c.get("geometry") or {}).get("bounds") for c in candidate_entries[:16]
        ],
    }
    inspect_sha = sha256_hex(canonical_json(inspect_payload))
    artifact_sha256s["inspect"] = inspect_sha
    stage_entries.append(_stage("inspect", inspect_sha, notes=["candidate-bounds"]))

    # Compact public candidate list for the study record (no nested geometry blobs).
    public_candidates = [
        {
            "id": c["id"],
            "kind": c["kind"],
            "residual": c["residual"],
            "confidence": c["confidence"],
            "certainty": c["certainty"],
            "selectionLoss": c["selectionLoss"],
            "svgSha256": c["svgSha256"],
            "measurementsSha256": c["measurementsSha256"],
            "provenanceSha256": c["provenanceSha256"],
            "geometrySha256": c["geometrySha256"],
            "fit": c["fit"],
            "geometry": c["geometry"],
        }
        for c in candidate_entries
    ]

    pre_publish: dict[str, Any] = {
        "schemaVersion": 1,
        "id": study_id,
        "operation": "study.generate",
        "stages": list(GENERATE_STAGES),
        "stageRecords": list(stage_entries),
        "artifactSha256s": dict(artifact_sha256s),
        "referenceSha256": imported.sha256,
        "referenceId": reference_id,
        "componentId": component_id,
        "canvas": canvas,
        "candidates": public_candidates,
        "relationshipHypotheses": relationship_payload,
        "evaluations": {},
        "selectedCandidateId": None,
        "selection": None,
        "adoption": None,
        "promotion": None,
        # Linking a registry reference never adopts; study.adopt stays explicit.
        "adopted": False,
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
    _write_study_record(project_root, record)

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
    total_ms = (time.perf_counter() - started) * 1000.0
    request_hash = sha256_hex(canonical_json(request))
    diagnostics = [
        f"studyId={study_id}",
        f"referenceSha256={imported.sha256}",
        f"stages={','.join(record['stages'])}",
        f"studySha256={final_published.sha256}",
        f"candidates={len(candidate_entries)}",
        f"componentId={component_id or ''}",
    ]
    receipt = OperationReceipt(
        schemaVersion=1,
        operation="study.generate",
        requestHash=request_hash,
        cache="uncacheable",
        inputs=[input_ref],
        outputs=[study_ref, *output_refs],
        implementation="motif_server.reconstruction/study",
        timingsMs={"total": round(total_ms, 3)},
        diagnostics=diagnostics,
    )

    return StudyResult(
        studyId=study_id,
        record=record,
        receipt=receipt,
        stages=tuple(record["stages"]),
        candidates=tuple(public_candidates),
    )


def _candidate_matches_component(candidate: dict[str, Any], component_id: str) -> bool:
    candidate_id = str(candidate.get("id") or "")
    token = f"-{component_id}"
    if (
        candidate_id == component_id
        or candidate_id.endswith(token)
        or f"{token}-" in candidate_id
    ):
        return True
    params = candidate.get("parameters")
    if isinstance(params, dict):
        if params.get("componentId") == component_id:
            return True
        primitives = params.get("primitives")
        if isinstance(primitives, list):
            for part in primitives:
                if isinstance(part, dict) and part.get("componentId") == component_id:
                    return True
    return False


def _public_fit_params(params: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in params.items():
        if key == "vertices" and isinstance(value, list):
            out["vertexCount"] = len(value)
            continue
        out[key] = value
    return out


def _stage(name: str, sha256: str, *, notes: list[str] | None = None) -> dict[str, Any]:
    return {
        "name": name,
        "sha256": sha256,
        "notes": list(notes or []),
    }


def _study_dir(project_root: Path) -> Path:
    return motif_directory(project_root) / "studies"


def _study_record_path(project_root: Path, study_id: str) -> Path:
    if not study_id or "/" in study_id or "\\" in study_id or ".." in study_id:
        raise ReconstructionError("invalid studyId", "invalid_request")
    return _study_dir(project_root) / f"{study_id}.json"


def _write_study_record(project_root: Path, record: dict[str, Any]) -> None:
    study_id = str(record.get("id") or "")
    path = _study_record_path(project_root, study_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(record, separators=(",", ":"), sort_keys=True), encoding="utf-8")


def _load_study_record(project_root: Path, study_id: str) -> dict[str, Any]:
    path = _study_record_path(project_root, study_id)
    if not path.is_file():
        raise ReconstructionError(f"study {study_id} was not found", "study_not_found")
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ReconstructionError(
            f"study {study_id} record is unreadable",
            "protocol",
        ) from exc
    if not isinstance(payload, dict):
        raise ReconstructionError(f"study {study_id} record is not an object", "protocol")
    return payload


def _touch_study_record(project_root: Path, record: dict[str, Any]) -> dict[str, Any]:
    """Persist the mutable study receipt and refresh its content-addressed snapshot."""
    published = publish_object(project_root, canonical_json(record).encode("utf-8"))
    record = {**record, "studyRecordSha256": published.sha256}
    _write_study_record(project_root, record)
    return record


def _require_candidate(record: dict[str, Any], candidate_id: str) -> dict[str, Any]:
    if not isinstance(candidate_id, str) or candidate_id.strip() == "":
        raise ReconstructionError("candidateId is required", "invalid_request")
    candidates = record.get("candidates")
    if not isinstance(candidates, list):
        raise ReconstructionError("study has no candidates", "candidate_not_found")
    for item in candidates:
        if isinstance(item, dict) and item.get("id") == candidate_id:
            return item
    raise ReconstructionError(
        f"candidate {candidate_id!r} was not found in the study",
        "candidate_not_found",
    )


def _resolve_destination(project_root: Path, destination: str) -> Path:
    root = project_root.resolve()
    path = Path(destination).expanduser()
    if not path.is_absolute():
        path = root / path
    resolved = path.resolve()
    if resolved != root and root not in resolved.parents:
        raise ReconstructionError(
            "destination escapes the project root",
            "invalid_path",
        )
    if not resolved.name.endswith(".design.ts"):
        raise ReconstructionError(
            "destination must be a .design.ts module",
            "invalid_request",
        )
    return resolved


def _mutation_receipt(
    project_root: Path,
    *,
    operation: str,
    study_id: str,
    record: dict[str, Any],
    started: float,
    diagnostics: list[str],
    output_id: str,
    output_sha: str,
    output_bytes: int,
    media_type: str,
) -> OperationReceipt:
    request = {
        "schemaVersion": 1,
        "projectId": "study",
        "operation": operation,
        "inputs": [],
        "parameters": {"studyId": study_id},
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
    study_sha = str(record.get("studyRecordSha256") or "")
    study_ref = ArtifactRef(
        schemaVersion=1,
        id=study_id,
        sha256=study_sha or output_sha,
        mediaType="application/json",
        bytes=len(canonical_json(record).encode("utf-8")),
    )
    out_ref = ArtifactRef(
        schemaVersion=1,
        id=output_id,
        sha256=output_sha,
        mediaType=media_type,
        bytes=output_bytes,
    )
    total_ms = (time.perf_counter() - started) * 1000.0
    # Library ops beyond study.generate are not yet in MotifOperation; construct
    # without validating the operation literal so contracts stay frozen.
    return OperationReceipt.model_construct(
        schemaVersion=1,
        operation=operation,
        requestHash=sha256_hex(canonical_json(request)),
        cache="uncacheable",
        inputs=[],
        outputs=[study_ref, out_ref],
        implementation="motif_server.reconstruction/study",
        timingsMs={"total": round(total_ms, 3)},
        diagnostics=diagnostics,
    )
