"""Deterministic evaluation against caller-supplied observation facts.

Critique stays off: Motif stores submitted creative text and never calls a
model provider. Engineering and perceptual checks only name what was measured
from the supplied facts.
"""

from __future__ import annotations

from typing import Any

from motif_server.contracts.models import (
    EvaluationArea,
    EvaluationRecord,
    InspectionMeasurement,
)
from motif_server.evaluation.errors import EvaluationError
from motif_server.evaluation.facts import ObservationFacts, revision_subject_id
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
) -> dict[str, Any]:
    record = EvaluationRecord(
        schemaVersion=1,
        id=record_id,
        subjectId=subject_id,
        area=area,
        gate=gate,
        summary=summary,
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


def _require_named_id(value: str, field: str) -> str:
    text = value.strip() if isinstance(value, str) else ""
    if not text:
        raise EvaluationError(
            f"pairwise preference requires {field}",
            "invalid_preference",
        )
    return text
