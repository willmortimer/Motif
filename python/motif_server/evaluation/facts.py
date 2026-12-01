"""Caller-supplied observation facts for local evaluation.

Motif does not fetch, invent, or score these facts. The evaluator only
reads what the service caller provides.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Mapping, Sequence

from motif_server.contracts.models import Diagnostic, InspectionMeasurement


def revision_subject_id(revision_hash: str) -> str:
    """Address evaluation subjects per revision."""
    return f"revision:{revision_hash}"


@dataclass(frozen=True)
class ObservationFacts:
    """Facts about one observation of a revision.

    Fields are optional so callers can supply only what they measured.
    """

    observation_id: str | None = None
    revision_hash: str | None = None
    artwork_present: bool = False
    diagnostics: tuple[Diagnostic, ...] = ()
    measurements: tuple[InspectionMeasurement, ...] = ()
    digest: str | None = None

    @classmethod
    def from_mapping(cls, data: Mapping[str, Any] | None) -> ObservationFacts:
        if data is None:
            return cls()
        diagnostics = tuple(
            item if isinstance(item, Diagnostic) else Diagnostic.model_validate(item)
            for item in _as_sequence(data.get("diagnostics"))
        )
        measurements = tuple(
            item
            if isinstance(item, InspectionMeasurement)
            else InspectionMeasurement.model_validate(item)
            for item in _as_sequence(data.get("measurements"))
        )
        artwork = data.get("artwork_present", data.get("artworkPresent", False))
        return cls(
            observation_id=_optional_str(
                data.get("observation_id", data.get("observationId"))
            ),
            revision_hash=_optional_str(
                data.get("revision_hash", data.get("revisionHash"))
            ),
            artwork_present=bool(artwork),
            diagnostics=diagnostics,
            measurements=measurements,
            digest=_optional_str(data.get("digest")),
        )


def _optional_str(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text if text else None


def _as_sequence(value: Any) -> Sequence[Any]:
    if value is None:
        return ()
    if isinstance(value, (str, bytes)):
        return ()
    if isinstance(value, Sequence):
        return value
    return ()
