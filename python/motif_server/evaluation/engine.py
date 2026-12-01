"""Deterministic evaluation against caller-supplied observation facts.

Critique stays off: Motif stores submitted creative text and never calls a
model provider. Engineering and perceptual checks only name what was measured
from the supplied facts. Fidelity and comparative modes use visual metrics
without calling a model provider.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from motif_server.contracts.models import (
    ComparisonPurpose,
    EvaluationArea,
    EvaluationRecord,
    InspectionMeasurement,
    VisualComparison,
)
from motif_server.evaluation.errors import EvaluationError
from motif_server.evaluation.facts import ObservationFacts, revision_subject_id
from motif_server.evaluation.visual import compare_rasters
from motif_server.persistence.evaluations import put_evaluation


def run_engineering_checks(
    project_root: Any,
    *,
    revision_hash: str,
    observation: ObservationFacts | dict[str, Any],
) -> list[dict[str, Any]]:
    """Write engineering EvaluationRecord rows for one revision observation."""
    rev = _require_revision_hash(revision_hash)
    facts = _coerce_facts(observation)
    subject = revision_subject_id(rev)
    written: list[dict[str, Any]] = []

    artwork_ok = facts.artwork_present
    written.append(
        _store(
            project_root,
            record_id=f"eng:{rev}:artwork",
            subject_id=subject,
            area="engineering",
            gate=artwork_ok,
            summary=(
                "artwork present"
                if artwork_ok
                else "missing artwork: observation supplied no artwork"
            ),
        )
    )

    observed_hash = facts.revision_hash
    hash_ok = observed_hash is not None and observed_hash == rev
    if observed_hash is None:
        hash_summary = (
            f"revision hash mismatch: observation omitted revision hash; "
            f"expected {rev}"
        )
    elif hash_ok:
        hash_summary = f"revision hash matches {rev}"
    else:
        hash_summary = (
            f"revision hash mismatch: observed {observed_hash}; expected {rev}"
        )
    written.append(
        _store(
            project_root,
            record_id=f"eng:{rev}:revision-hash",
            subject_id=subject,
            area="engineering",
            gate=hash_ok,
            summary=hash_summary,
        )
    )

    error_diagnostics = [
        d for d in facts.diagnostics if d.severity == "error"
    ]
    if error_diagnostics:
        codes = ", ".join(f"{d.code}: {d.message}" for d in error_diagnostics)
        written.append(
            _store(
                project_root,
                record_id=f"eng:{rev}:diagnostic-error",
                subject_id=subject,
                area="engineering",
                gate=False,
                summary=f"inspection diagnostic severity error: {codes}",
            )
        )
    else:
        written.append(
            _store(
                project_root,
                record_id=f"eng:{rev}:diagnostic-error",
                subject_id=subject,
                area="engineering",
                gate=True,
                summary="no inspection diagnostics with severity error",
            )
        )

    for measurement in facts.measurements:
        written.append(_measurement_check(project_root, rev, subject, measurement))

    return written


def run_perceptual_checks(
    project_root: Any,
    *,
    revision_hash: str,
    observation_a: ObservationFacts | dict[str, Any] | None = None,
    observation_b: ObservationFacts | dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Compare two observations when digests or measurement lists are paired.

    Does not score aesthetics. A one-sided call stores a failing perceptual
    record stating the pair was not supplied.
    """
    rev = _require_revision_hash(revision_hash)
    subject = revision_subject_id(rev)
    a = _coerce_facts(observation_a) if observation_a is not None else None
    b = _coerce_facts(observation_b) if observation_b is not None else None

    if a is None or b is None:
        return [
            _store(
                project_root,
                record_id=f"perceptual:{rev}:pair",
                subject_id=subject,
                area="perceptual",
                gate=False,
                summary="perceptual pair was not supplied",
            )
        ]

    has_digests = a.digest is not None and b.digest is not None
    has_measurements = bool(a.measurements) and bool(b.measurements)
    if not has_digests and not has_measurements:
        return [
            _store(
                project_root,
                record_id=f"perceptual:{rev}:pair",
                subject_id=subject,
                area="perceptual",
                gate=False,
                summary=(
                    "perceptual pair was not supplied: need both digests or "
                    "both measurement lists"
                ),
            )
        ]

    parts: list[str] = []
    gate = True

    if has_digests:
        assert a.digest is not None and b.digest is not None
        if a.digest == b.digest:
            parts.append(f"digests match ({a.digest})")
        else:
            gate = False
            parts.append(f"digests differ: a={a.digest} b={b.digest}")

    if has_measurements:
        compared, measurements_ok = _compare_measurements(a.measurements, b.measurements)
        parts.append(compared)
        if not measurements_ok:
            gate = False

    return [
        _store(
            project_root,
            record_id=f"perceptual:{rev}:pair",
            subject_id=subject,
            area="perceptual",
            gate=gate,
            summary="; ".join(parts),
        )
    ]


def store_pairwise_preference(
    project_root: Any,
    *,
    revision_hash: str,
    winner_id: str,
    loser_id: str,
) -> dict[str, Any]:
    """Store an explicit pairwise preference. Does not infer a winner."""
    rev = _require_revision_hash(revision_hash)
    winner = _require_named_id(winner_id, "winner_id")
    loser = _require_named_id(loser_id, "loser_id")
    if winner == loser:
        raise EvaluationError(
            "pairwise preference requires distinct winner_id and loser_id",
            "invalid_preference",
        )
    return _store(
        project_root,
        record_id=f"preference:{rev}:{winner}:{loser}",
        subject_id=revision_subject_id(rev),
        area="perceptual",
        gate=True,
        summary=f"preferred {winner} over {loser}",
    )


def submit_critique(
    project_root: Any,
    *,
    subject_id: str,
    summary: str,
    observation_id: str | None,
) -> dict[str, Any]:
    """Store a creative critique from caller-supplied text only.

    Rejects when the subject has no observation id. Does not generate text or
    call a model.
    """
    subject = subject_id.strip() if isinstance(subject_id, str) else ""
    if not subject:
        raise EvaluationError("subject_id is required", "invalid_subject")
    text = summary.strip() if isinstance(summary, str) else ""
    if not text:
        raise EvaluationError("critique summary is required", "invalid_summary")
    obs = observation_id.strip() if isinstance(observation_id, str) else ""
    if not obs:
        raise EvaluationError(
            "critique rejected: subject has no observation id",
            "missing_observation",
        )
    return _store(
        project_root,
        record_id=f"creative:{subject}:{obs}",
        subject_id=subject,
        area="creative",
        gate=False,
        summary=text,
    )


def run_fidelity_check(
    project_root: Any,
    *,
    subject_id: str,
    comparison: VisualComparison | None = None,
    left: np.ndarray | None = None,
    right: np.ndarray | None = None,
    purpose: ComparisonPurpose | None = None,
    alignment: str = "pixel",
    background: str = "transparent",
    renderer: str = "fidelity",
) -> dict[str, Any]:
    """Store a fidelity EvaluationRecord from a VisualComparison.

    ``gate`` is the opposite of ``comparison.failed``. Identity purpose keeps
    ``failed`` false (gate true) even when metrics move; regression fails the
    gate when IoU < 0.9 or Hausdorff > 2. Does not call a model.
    """
    subject = _require_named_id(
        subject_id,
        "subject_id",
        code="invalid_subject",
        context="fidelity check",
    )
    resolved = _resolve_comparison(
        comparison,
        left=left,
        right=right,
        purpose=purpose,
        alignment=alignment,
        background=background,
        renderer=renderer,
    )
    iou = resolved.metrics.iou
    hausdorff = resolved.metrics.hausdorff
    summary = f"iou={iou:.6g}; hausdorff={hausdorff:.6g}"
    return _store(
        project_root,
        record_id=(
            f"fidelity:{subject}:{resolved.purpose}:"
            f"{resolved.leftSha256[:12]}:{resolved.rightSha256[:12]}"
        ),
        subject_id=subject,
        area="fidelity",
        gate=not resolved.failed,
        summary=summary,
        purpose=resolved.purpose,
    )


def run_comparative_check(
    project_root: Any,
    *,
    subject_id: str,
    left_sha256: str,
    right_sha256: str,
    objective: str,
    choice: str | None = None,
    left: np.ndarray | None = None,
    right: np.ndarray | None = None,
    left_hausdorff: float | None = None,
    right_hausdorff: float | None = None,
    alignment: str = "pixel",
    background: str = "transparent",
    renderer: str = "comparative",
) -> dict[str, Any]:
    """Rank two artifact digests against a stated objective. No model call.

    When ``objective`` is ``\"fidelity\"``, the winner is the side with the
    lower caller-supplied hausdorff-to-reference score. Otherwise the winner
    is the caller-supplied ``choice`` of ``\"left\"`` or ``\"right\"``. When
    both rasters are supplied, pairwise visual metrics are appended to the
    summary.
    """
    subject = _require_named_id(
        subject_id,
        "subject_id",
        code="invalid_subject",
        context="comparative check",
    )
    left_sha = _require_named_id(
        left_sha256,
        "left_sha256",
        code="invalid_comparative",
        context="comparative check",
    )
    right_sha = _require_named_id(
        right_sha256,
        "right_sha256",
        code="invalid_comparative",
        context="comparative check",
    )
    if left_sha == right_sha:
        raise EvaluationError(
            "comparative check requires distinct left_sha256 and right_sha256",
            "invalid_comparative",
        )
    objective_text = objective.strip() if isinstance(objective, str) else ""
    if not objective_text:
        raise EvaluationError("objective is required", "invalid_comparative")

    metric_parts: list[str] = []
    if left is not None or right is not None:
        if left is None or right is None:
            raise EvaluationError(
                "comparative rasters require both left and right arrays",
                "invalid_comparative",
            )
        pair = compare_rasters(
            left,
            right,
            purpose="identity",
            alignment=alignment,
            background=background,
            renderer=renderer,
        )
        metric_parts.append(
            f"iou={pair.metrics.iou:.6g}; hausdorff={pair.metrics.hausdorff:.6g}"
        )

    if objective_text == "fidelity":
        if left_hausdorff is None or right_hausdorff is None:
            raise EvaluationError(
                "comparative fidelity objective requires left_hausdorff and "
                "right_hausdorff (distances to the shared reference)",
                "invalid_comparative",
            )
        winner_side = (
            "left" if float(left_hausdorff) <= float(right_hausdorff) else "right"
        )
        metric_parts.insert(
            0,
            (
                f"left_hausdorff={float(left_hausdorff):.6g}; "
                f"right_hausdorff={float(right_hausdorff):.6g}"
            ),
        )
    else:
        picked = choice.strip() if isinstance(choice, str) else ""
        if picked not in {"left", "right"}:
            raise EvaluationError(
                "comparative choice must be \"left\" or \"right\" when "
                "objective is not \"fidelity\"",
                "invalid_comparative",
            )
        winner_side = picked

    winner_sha = left_sha if winner_side == "left" else right_sha
    loser_sha = right_sha if winner_side == "left" else left_sha
    parts = [
        f"objective={objective_text}",
        f"winner={winner_side} ({winner_sha})",
        f"loser={loser_sha}",
        *metric_parts,
    ]
    return _store(
        project_root,
        record_id=(
            f"comparative:{subject}:{left_sha[:12]}:{right_sha[:12]}:"
            f"{objective_text}"
        ),
        subject_id=subject,
        area="comparative",
        gate=True,
        summary="; ".join(parts),
    )


def _resolve_comparison(
    comparison: VisualComparison | None,
    *,
    left: np.ndarray | None,
    right: np.ndarray | None,
    purpose: ComparisonPurpose | None,
    alignment: str,
    background: str,
    renderer: str,
) -> VisualComparison:
    if comparison is not None:
        if not isinstance(comparison, VisualComparison):
            raise EvaluationError(
                "comparison must be a VisualComparison",
                "invalid_comparison",
            )
        return comparison
    if left is None or right is None or purpose is None:
        raise EvaluationError(
            "fidelity check requires comparison or left, right, and purpose",
            "invalid_comparison",
        )
    return compare_rasters(
        left,
        right,
        purpose=purpose,
        alignment=alignment,
        background=background,
        renderer=renderer,
    )


def _measurement_check(
    project_root: Any,
    revision_hash: str,
    subject_id: str,
    measurement: InspectionMeasurement,
) -> dict[str, Any]:
    name = measurement.name
    if measurement.certainty == "unavailable":
        return _store(
            project_root,
            record_id=f"eng:{revision_hash}:measurement:{name}",
            subject_id=subject_id,
            area="engineering",
            gate=False,
            summary=(
                f"measurement {name}: certainty unavailable when a number "
                f"was required"
            ),
        )
    if measurement.value is None:
        return _store(
            project_root,
            record_id=f"eng:{revision_hash}:measurement:{name}",
            subject_id=subject_id,
            area="engineering",
            gate=False,
            summary=(
                f"measurement {name}: value unavailable when a number "
                f"was required (certainty={measurement.certainty})"
            ),
        )
    return _store(
        project_root,
        record_id=f"eng:{revision_hash}:measurement:{name}",
        subject_id=subject_id,
        area="engineering",
        gate=True,
        summary=(
            f"measurement {name}={measurement.value} {measurement.unit} "
            f"(certainty={measurement.certainty})"
        ),
    )


def _compare_measurements(
    left: tuple[InspectionMeasurement, ...],
    right: tuple[InspectionMeasurement, ...],
) -> tuple[str, bool]:
    right_by_name = {item.name: item for item in right}
    notes: list[str] = []
    ok = True
    for item in left:
        other = right_by_name.get(item.name)
        if other is None:
            ok = False
            notes.append(f"{item.name}: present only on a")
            continue
        if item.value is None or other.value is None:
            ok = False
            notes.append(
                f"{item.name}: value missing "
                f"(a={item.value}, b={other.value})"
            )
            continue
        if item.value == other.value:
            notes.append(f"{item.name}: {item.value} == {other.value}")
        else:
            ok = False
            notes.append(f"{item.name}: {item.value} != {other.value}")
    left_names = {item.name for item in left}
    for item in right:
        if item.name not in left_names:
            ok = False
            notes.append(f"{item.name}: present only on b")
    if not notes:
        return "measurement lists compared (empty overlap)", False
    return "measurements: " + "; ".join(notes), ok


def _store(
    project_root: Any,
    *,
    record_id: str,
    subject_id: str,
    area: EvaluationArea,
    gate: bool,
    summary: str,
    purpose: ComparisonPurpose | None = None,
) -> dict[str, Any]:
    record = EvaluationRecord(
        schemaVersion=1,
        id=record_id,
        subjectId=subject_id,
        area=area,
        gate=gate,
        summary=summary,
        purpose=purpose,
    )
    return put_evaluation(project_root, record)


def _coerce_facts(
    observation: ObservationFacts | dict[str, Any],
) -> ObservationFacts:
    if isinstance(observation, ObservationFacts):
        return observation
    return ObservationFacts.from_mapping(observation)


def _require_revision_hash(revision_hash: str) -> str:
    text = revision_hash.strip() if isinstance(revision_hash, str) else ""
    if not text:
        raise EvaluationError("revision_hash is required", "invalid_revision")
    return text


def _require_named_id(
    value: str,
    field: str,
    *,
    code: str = "invalid_preference",
    context: str = "pairwise preference",
) -> str:
    text = value.strip() if isinstance(value, str) else ""
    if not text:
        raise EvaluationError(
            f"{context} requires {field}",
            code,
        )
    return text
