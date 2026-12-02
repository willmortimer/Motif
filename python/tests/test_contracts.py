from __future__ import annotations

import json
from pathlib import Path
from typing import Any, get_args

import pytest
from pydantic import TypeAdapter

from motif_server.contracts import (
    ArtifactRef,
    ConstructionGraph,
    ConstructionNode,
    DesignRenderOutput,
    DesignRevision,
    DesignRevisionIdentity,
    Diagnostic,
    EvaluationRecord,
    ExportManifest,
    GeometryBounds,
    GeometryDocument,
    GeometryPath,
    IdentityDefinition,
    InspectionReport,
    JobRecord,
    JobState,
    MeasurementCertainty,
    MotifOperation,
    OperationReceipt,
    ConstructionDraft,
    OpticalReport,
    OpticalStudy,
    ProjectBinding,
    QualificationReceipt,
    RelationshipHypothesisDocument,
    SegmentFitReport,
    VisualComparison,
    WordmarkSpacing,
    ArtifactComparisonRequest,
    DiscoveryReport,
    IdentityRequirements,
    ObservationRequest,
    ObservationResult,
    OpticalStudyRequest,
    ReferencePack,
    ReferenceRecord,
    RuntimeManifest,
    ServiceHealth,
    StudyContactSheet,
    OperationRequest,
    PathSegment,
    Point,
    ReferenceAsset,
    RenderIdentity,
    RenderProfile,
    ResolvedDesignRevision,
    StudyDefinition,
    canonical_json,
    revision_hash,
    sha256_hex,
)

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "fixtures" / "protocols"

MODEL_BY_CONTRACT: dict[str, Any] = {
    "ArtifactRef": ArtifactRef,
    "ConstructionGraph": ConstructionGraph,
    "ConstructionNode": ConstructionNode,
    "DesignRenderOutput": DesignRenderOutput,
    "DesignRevision": DesignRevision,
    "Diagnostic": Diagnostic,
    "EvaluationRecord": EvaluationRecord,
    "ExportManifest": ExportManifest,
    "GeometryBounds": GeometryBounds,
    "GeometryDocument": GeometryDocument,
    "GeometryPath": GeometryPath,
    "IdentityDefinition": IdentityDefinition,
    "InspectionReport": InspectionReport,
    "JobRecord": JobRecord,
    "OperationReceipt": OperationReceipt,
    "OperationRequest": OperationRequest,
    "ReferenceAsset": ReferenceAsset,
    "RenderProfile": RenderProfile,
    "ResolvedDesignRevision": ResolvedDesignRevision,
    "DesignRevisionIdentity": DesignRevisionIdentity,
    "RenderIdentity": RenderIdentity,
    "QualificationReceipt": QualificationReceipt,
    "ConstructionDraft": ConstructionDraft,
    "OpticalReport": OpticalReport,
    "OpticalStudy": OpticalStudy,
    "ProjectBinding": ProjectBinding,
    "RelationshipHypothesisDocument": RelationshipHypothesisDocument,
    "SegmentFitReport": SegmentFitReport,
    "VisualComparison": VisualComparison,
    "WordmarkSpacing": WordmarkSpacing,
    "RuntimeManifest": RuntimeManifest,
    "ServiceHealth": ServiceHealth,
    "StudyContactSheet": StudyContactSheet,
    "ReferenceRecord": ReferenceRecord,
    "ReferencePack": ReferencePack,
    "ArtifactComparisonRequest": ArtifactComparisonRequest,
    "ObservationRequest": ObservationRequest,
    "ObservationResult": ObservationResult,
    "OpticalStudyRequest": OpticalStudyRequest,
    "DiscoveryReport": DiscoveryReport,
    "IdentityRequirements": IdentityRequirements,
    "StudyDefinition": StudyDefinition,
}

LITERAL_BY_CONTRACT: dict[str, Any] = {
    "JobState": JobState,
    "MeasurementCertainty": MeasurementCertainty,
    "MotifOperation": MotifOperation,
}

POINT_ADAPTER = TypeAdapter(Point)
PATH_SEGMENT_ADAPTER = TypeAdapter(PathSegment)


def _fixture_files() -> list[Path]:
    return sorted(FIXTURES_DIR.glob("*.json"))


@pytest.mark.parametrize("fixture_path", _fixture_files(), ids=lambda p: p.name)
def test_protocol_fixture(fixture_path: Path) -> None:
    data = json.loads(fixture_path.read_text(encoding="utf-8"))
    contract = data["contract"]
    payload = data["payload"]
    expected_hash = data["expectedHash"]

    if contract in MODEL_BY_CONTRACT:
        MODEL_BY_CONTRACT[contract].model_validate(payload)
    elif contract == "Point":
        POINT_ADAPTER.validate_python(payload)
    elif contract == "PathSegment":
        PATH_SEGMENT_ADAPTER.validate_python(payload)
    elif contract in LITERAL_BY_CONTRACT:
        literal = LITERAL_BY_CONTRACT[contract]
        assert payload in get_args(literal)
    else:
        pytest.fail(f"unknown contract {contract}")

    if expected_hash != "UNSET":
        digest = sha256_hex(canonical_json(payload))
        assert digest == expected_hash


def test_revision_hash_stability() -> None:
    base = {
        "schemaVersion": 1,
        "projectId": "demo",
        "designId": "mark",
        "variantId": "default",
        "sourceDigest": "0000000000000000000000000000000000000000000000000000000000000000",
        "dependencyDigest": "1111111111111111111111111111111111111111111111111111111111111111",
        "resolvedArgs": {"stroke": 2},
        "renderProfileId": "svg-default",
    }
    assert revision_hash(base) == revision_hash(dict(base))
    changed = {**base, "resolvedArgs": {"stroke": 3}}
    assert revision_hash(changed) != revision_hash(base)
    sourced = {
        **base,
        "sourceDigest": "2222222222222222222222222222222222222222222222222222222222222222",
    }
    assert revision_hash(sourced) != revision_hash(base)
