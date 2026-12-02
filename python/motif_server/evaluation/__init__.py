"""Local evaluation: engineering, perceptual, fidelity, preference, critique.

Critique stays off. Callers may submit creative text about an existing
observation; Motif does not call a model provider.
"""

from __future__ import annotations

from motif_server.evaluation.artifacts import compare_stored_artifacts
from motif_server.evaluation.engine import (
    run_comparative_check,
    run_engineering_checks,
    run_fidelity_check,
    run_perceptual_checks,
    store_pairwise_preference,
    submit_critique,
)
from motif_server.evaluation.errors import EvaluationError
from motif_server.evaluation.facts import ObservationFacts, revision_subject_id

__all__ = [
    "EvaluationError",
    "ObservationFacts",
    "compare_stored_artifacts",
    "revision_subject_id",
    "run_comparative_check",
    "run_engineering_checks",
    "run_fidelity_check",
    "run_perceptual_checks",
    "store_pairwise_preference",
    "submit_critique",
]
