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
    DesignRevision,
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
    OperationRequest,
    PathSegment,
    Point,
    ReferenceAsset,
    RenderProfile,
    StudyDefinition,
    canonical_json,
    sha256_hex,
)

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "fixtures" / "protocols"

MODEL_BY_CONTRACT: dict[str, Any] = {
    "ArtifactRef": ArtifactRef,
    "ConstructionGraph": ConstructionGraph,
    "ConstructionNode": ConstructionNode,
    "DesignRevision": DesignRevision,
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