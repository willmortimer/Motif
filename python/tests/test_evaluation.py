"""Evaluation engine: engineering, perceptual, preference, and critique."""

from __future__ import annotations

from pathlib import Path

import pytest

from motif_server.contracts.models import Diagnostic, InspectionMeasurement
from motif_server.evaluation import (
    EvaluationError,
    ObservationFacts,
    revision_subject_id,
    run_engineering_checks,
    run_perceptual_checks,
    store_pairwise_preference,
    submit_critique,
)
from motif_server.persistence.evaluations import get_evaluation


REVISION = "rev-abc123"


def test_engineering_fails_on_revision_hash_mismatch(tmp_path: Path) -> None:
    observation = ObservationFacts(
        observation_id="obs-1",
        revision_hash="other-revision",
        artwork_present=True,
        diagnostics=(),
        measurements=(),
    )
    records = run_engineering_checks(
        tmp_path,
        revision_hash=REVISION,
        observation=observation,
    )
    by_id = {row["id"]: row for row in records}
    mismatch = by_id[f"eng:{REVISION}:revision-hash"]
    assert mismatch["area"] == "engineering"
    assert mismatch["gate"] is False
    assert mismatch["subjectId"] == revision_subject_id(REVISION)
    assert "mismatch" in mismatch["summary"]
    assert REVISION in mismatch["summary"]
    stored = get_evaluation(tmp_path, mismatch["id"])
    assert stored is not None
    assert stored["gate"] is False


def test_perceptual_refuses_one_sided_pair(tmp_path: Path) -> None:
    only_a = ObservationFacts(
        observation_id="obs-a",
        revision_hash=REVISION,
        digest="digest-a",
        measurements=(
            InspectionMeasurement(
                name="width",
                value=10.0,
                unit="px",
                certainty="exact",
            ),
        ),
    )
    records = run_perceptual_checks(
        tmp_path,
        revision_hash=REVISION,
        observation_a=only_a,
        observation_b=None,
    )
    assert len(records) == 1
    row = records[0]
    assert row["area"] == "perceptual"
    assert row["gate"] is False
    assert "pair was not supplied" in row["summary"]
    assert row["subjectId"] == revision_subject_id(REVISION)


def test_pairwise_preference_stores_named_winner(tmp_path: Path) -> None:
    stored = store_pairwise_preference(
        tmp_path,
        revision_hash=REVISION,
        winner_id="candidate-a",
        loser_id="candidate-b",
    )
    assert stored["area"] == "perceptual"
    assert stored["gate"] is True
    assert stored["summary"] == "preferred candidate-a over candidate-b"
    assert stored["subjectId"] == revision_subject_id(REVISION)
    fetched = get_evaluation(tmp_path, stored["id"])
    assert fetched is not None
    assert fetched["summary"] == "preferred candidate-a over candidate-b"

    with pytest.raises(EvaluationError) as excinfo:
        store_pairwise_preference(
            tmp_path,
            revision_hash=REVISION,
            winner_id="",
            loser_id="candidate-b",
        )
    assert excinfo.value.code == "invalid_preference"


def test_critique_rejected_without_observation(tmp_path: Path) -> None:
    with pytest.raises(EvaluationError) as excinfo:
        submit_critique(
            tmp_path,
            subject_id=revision_subject_id(REVISION),
            summary="line weight feels uneven at small sizes",
            observation_id=None,
        )
    assert excinfo.value.code == "missing_observation"
    assert get_evaluation(
        tmp_path, f"creative:{revision_subject_id(REVISION)}:"
    ) is None

    accepted = submit_critique(
        tmp_path,
        subject_id=revision_subject_id(REVISION),
        summary="line weight feels uneven at small sizes",
        observation_id="obs-42",
    )
    assert accepted["area"] == "creative"
    assert accepted["gate"] is False
    assert accepted["summary"] == "line weight feels uneven at small sizes"
    assert accepted["subjectId"] == revision_subject_id(REVISION)


def test_engineering_passes_when_facts_hold(tmp_path: Path) -> None:
    observation = ObservationFacts(
        observation_id="obs-ok",
        revision_hash=REVISION,
        artwork_present=True,
        diagnostics=(
            Diagnostic(
                schemaVersion=1,
                severity="info",
                code="note",
                message="ok",
            ),
        ),
        measurements=(
            InspectionMeasurement(
                name="width",
                value=24.0,
                unit="px",
                certainty="exact",
            ),
        ),
    )
    records = run_engineering_checks(
        tmp_path,
        revision_hash=REVISION,
        observation=observation,
    )
    assert all(row["gate"] is True for row in records)
    assert all(row["subjectId"] == revision_subject_id(REVISION) for row in records)
