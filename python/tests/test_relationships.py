"""Relationship hypothesis inference from geometric primitives."""

from __future__ import annotations

from motif_server.contracts.models import RelationshipHypothesisDocument
from motif_server.fitting.relationships import infer_relationships


def _by_kind(doc: RelationshipHypothesisDocument, kind: str):
    return [h for h in doc.hypotheses if h.kind == kind]


def test_six_sector_seal_proposes_repetition_and_radial() -> None:
    center = [64.0, 64.0]
    primitives = []
    for i in range(6):
        primitives.append(
            {
                "id": f"sector-{i}",
                "kind": "sector",
                "parameters": {
                    "center": list(center),
                    "radius": 40.0,
                    "angle": 40.0,
                    "startAngle": i * 60.0,
                },
            }
        )

    doc = infer_relationships(primitives)
    assert isinstance(doc, RelationshipHypothesisDocument)
    assert doc.schemaVersion == 1

    repetitions = _by_kind(doc, "repetition")
    assert len(repetitions) == 1
    rep = repetitions[0]
    assert rep.adopted is False
    assert rep.parameters["count"] == 6
    assert rep.parameters["center"] == center
    assert set(rep.participants) == {f"sector-{i}" for i in range(6)}
    assert isinstance(rep.residual, (int, float))

    radials = _by_kind(doc, "radial-symmetry")
    concentrics = _by_kind(doc, "concentric")
    assert radials or concentrics
    for hyp in [*radials, *concentrics]:
        assert hyp.adopted is False
        assert hyp.parameters["center"] == center
        assert isinstance(hyp.residual, (int, float))


def test_equal_thickness() -> None:
    primitives = [
        {
            "id": "ring-outer",
            "kind": "circle",
            "parameters": {"center": [0.0, 0.0], "radius": 20.0, "thickness": 4.0},
        },
        {
            "id": "ring-inner",
            "kind": "circle",
            "parameters": {"center": [0.0, 0.0], "radius": 10.0, "thickness": 4.0},
        },
        {
            "id": "stroke-line",
            "kind": "line",
            "parameters": {
                "start": [0.0, 0.0],
                "end": [10.0, 0.0],
                "thickness": 4.05,
            },
        },
    ]
    doc = infer_relationships(primitives)
    equals = _by_kind(doc, "equal-thickness")
    assert equals
    hyp = equals[0]
    assert hyp.adopted is False
    assert set(hyp.participants) >= {"ring-outer", "ring-inner"}
    assert abs(float(hyp.parameters["thickness"]) - 4.0) < 0.1
    assert isinstance(hyp.residual, (int, float))


def test_parallel_lines() -> None:
    primitives = [
        {
            "id": "bar-a",
            "kind": "line",
            "parameters": {"start": [0.0, 0.0], "end": [20.0, 0.0]},
        },
        {
            "id": "bar-b",
            "kind": "line",
            "parameters": {"start": [0.0, 8.0], "end": [20.0, 8.1]},
        },
    ]
    doc = infer_relationships(primitives)
    parallels = _by_kind(doc, "parallel")
    assert parallels
    hyp = parallels[0]
    assert hyp.adopted is False
    assert set(hyp.participants) == {"bar-a", "bar-b"}
    assert isinstance(hyp.residual, (int, float))


def test_bilateral_symmetry() -> None:
    primitives = [
        {
            "id": "left",
            "kind": "circle",
            "parameters": {"center": [-10.0, 0.0], "radius": 5.0},
        },
        {
            "id": "right",
            "kind": "circle",
            "parameters": {"center": [10.0, 0.0], "radius": 5.0},
        },
    ]
    doc = infer_relationships(primitives)
    mirrors = _by_kind(doc, "bilateral-symmetry")
    assert mirrors
    hyp = mirrors[0]
    assert hyp.adopted is False
    assert set(hyp.participants) == {"left", "right"}
    assert hyp.parameters.get("axis") == "vertical"
    assert isinstance(hyp.residual, (int, float))


def test_tangency() -> None:
    primitives = [
        {
            "id": "c1",
            "kind": "circle",
            "parameters": {"center": [0.0, 0.0], "radius": 10.0},
        },
        {
            "id": "c2",
            "kind": "circle",
            "parameters": {"center": [15.0, 0.0], "radius": 5.0},
        },
    ]
    doc = infer_relationships(primitives)
    tangents = _by_kind(doc, "tangency")
    assert tangents
    hyp = tangents[0]
    assert hyp.adopted is False
    assert set(hyp.participants) == {"c1", "c2"}
    assert hyp.parameters.get("mode") in {"external", "internal"}
    assert hyp.residual < 0.2


def test_modular_spacing() -> None:
    primitives = [
        {
            "id": "r0",
            "kind": "circle",
            "parameters": {"center": [0.0, 0.0], "radius": 10.0},
        },
        {
            "id": "r1",
            "kind": "circle",
            "parameters": {"center": [0.0, 0.0], "radius": 20.0},
        },
        {
            "id": "r2",
            "kind": "circle",
            "parameters": {"center": [0.0, 0.0], "radius": 30.0},
        },
    ]
    doc = infer_relationships(primitives)
    modules = _by_kind(doc, "modular-spacing")
    assert modules
    hyp = modules[0]
    assert hyp.adopted is False
    assert set(hyp.participants) == {"r0", "r1", "r2"}
    assert abs(float(hyp.parameters["module"]) - 10.0) < 1e-6
    assert isinstance(hyp.residual, (int, float))
    # Concentric is also expected for the same shared center.
    assert _by_kind(doc, "concentric")
