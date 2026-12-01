"""Study receipt attachment for unadopted relationship hypotheses."""

from __future__ import annotations

import inspect

from motif_server.contracts.models import RelationshipHypothesisDocument
from motif_server.fitting.models import FitCandidate
from motif_server.fitting.relationships import hypotheses_from_fit_candidates
from motif_server.reconstruction.study import run_study_adopt


def test_six_sector_candidates_yield_count_six_unadopted() -> None:
    center = [64.0, 64.0]
    candidates = [
        FitCandidate(
            id=f"sector-{index}",
            kind="sector",
            parameters={
                "center": list(center),
                "radius": 40.0,
                "angle": 40.0,
                "startAngle": index * 60.0,
            },
            residual=0.01,
            confidence=0.99,
            certainty="tolerance",
            geometry={"schemaVersion": 1, "id": f"sector-{index}", "primitives": []},
            selectionLoss=0.1,
        )
        for index in range(6)
    ]

    doc = hypotheses_from_fit_candidates(candidates)
    assert isinstance(doc, RelationshipHypothesisDocument)
    assert doc.schemaVersion == 1

    repetitions = [h for h in doc.hypotheses if h.kind == "repetition"]
    assert len(repetitions) == 1
    rep = repetitions[0]
    assert rep.parameters["count"] == 6
    assert rep.adopted is False
    assert set(rep.participants) == {f"sector-{i}" for i in range(6)}

    payload = doc.model_dump(mode="json")
    assert payload["schemaVersion"] == 1
    assert all(item["adopted"] is False for item in payload["hypotheses"])
    assert any(
        item["kind"] == "repetition" and item["parameters"]["count"] == 6
        for item in payload["hypotheses"]
    )


def test_dict_candidates_map_without_fit_dataclass() -> None:
    candidates = [
        {
            "id": f"wedge-{index}",
            "kind": "sector",
            "parameters": {
                "center": [10.0, 10.0],
                "radius": 8.0,
                "sectorAngle": 50.0,
                "startAngle": index * 60.0,
            },
        }
        for index in range(6)
    ]
    doc = hypotheses_from_fit_candidates(candidates)
    repetitions = [h for h in doc.hypotheses if h.kind == "repetition"]
    assert repetitions
    assert repetitions[0].parameters["count"] == 6
    assert all(h.adopted is False for h in doc.hypotheses)


def test_study_adopt_requires_destination_and_does_not_set_adopted() -> None:
    signature = inspect.signature(run_study_adopt)
    assert "destination" in signature.parameters
    assert signature.parameters["destination"].default is inspect.Parameter.empty

    source = inspect.getsource(run_study_adopt)
    # Adoption writes a design module; it must not flip hypothesis.adopted.
    assert "relationshipHypotheses" not in source
    assert "adopted=True" not in source
    assert 'adopted": True' not in source
    assert '["adopted"] = True' not in source
