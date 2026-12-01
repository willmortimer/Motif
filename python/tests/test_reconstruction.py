"""Reconstruction study: generate candidates without writing design modules."""

from __future__ import annotations

from pathlib import Path

import pytest

from motif_server.contracts.canonical import sha256_hex
from motif_server.reconstruction.adopt import build_candidate_svg
from motif_server.reconstruction import (
    ADOPTED_DESIGN_RELATIVE,
    STAGES,
    ReconstructionError,
    run_study,
    run_study_adopt,
    run_study_evaluate,
    run_study_promote,
    run_study_select,
)

_REPO = Path(__file__).resolve().parents[2]
_FIXTURES = _REPO / "fixtures" / "reconstruction"


def _design_tree_snapshot(project: Path) -> dict[str, bytes]:
    designs = project / "examples" / "logo-reconstruction" / "designs"
    if not designs.is_dir():
        # Also cover a local designs/ tree if present.
        designs = project / "designs"
    if not designs.is_dir():
        return {}
    snapshot: dict[str, bytes] = {}
    for path in designs.rglob("*"):
        if path.is_file():
            snapshot[path.relative_to(project).as_posix()] = path.read_bytes()
    return snapshot


def test_generate_leaves_design_tree_unchanged(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    # Pre-seed an unrelated design so the tree exists but must stay untouched.
    seed = project / "examples" / "logo-reconstruction" / "designs" / "seed.design.ts"
    seed.parent.mkdir(parents=True, exist_ok=True)
    seed.write_text("// seed\n", encoding="utf-8")
    before = _design_tree_snapshot(project)

    reference = _FIXTURES / "circle.png"
    result = run_study(project, reference)

    assert "segment" in result.stages
    assert "trace" in result.stages
    assert set(STAGES).issubset(set(result.stages))
    assert "adopt" not in result.stages
    assert len(result.candidates) >= 1
    assert all("svgSha256" in c for c in result.candidates)
    assert all("measurementsSha256" in c for c in result.candidates)
    assert all("provenanceSha256" in c for c in result.candidates)

    # Study record carries stage names and sha256s — never raw image bytes.
    record_json = str(result.record)
    assert "artifactSha256s" in result.record
    assert reference.read_bytes().hex() not in record_json
    assert "base64" not in record_json.lower()

    after = _design_tree_snapshot(project)
    assert after == before
    assert not (project / ADOPTED_DESIGN_RELATIVE).exists()


def test_adopt_writes_only_requested_path(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    other = project / "examples" / "logo-reconstruction" / "designs" / "other.design.ts"
    other.parent.mkdir(parents=True, exist_ok=True)
    other.write_text("// other\n", encoding="utf-8")
    other_bytes = other.read_bytes()

    generated = run_study(project, _FIXTURES / "circle.png")
    candidate_id = generated.candidates[0]["id"]
    destination = ADOPTED_DESIGN_RELATIVE

    adopted = run_study_adopt(
        project,
        study_id=generated.studyId,
        candidate_id=candidate_id,
        destination=destination,
    )

    design_path = project / destination
    assert design_path.is_file()
    assert adopted.designPath == design_path.resolve()
    assert "defineDesign" in adopted.source
    assert design_path.read_text(encoding="utf-8") == adopted.source
    assert other.read_bytes() == other_bytes
    assert adopted.record.get("adoption", {}).get("candidateId") == candidate_id
    candidate = generated.candidates[0]
    expected_svg = build_candidate_svg(
        candidate=candidate.get("fit"),
        geometry=candidate.get("geometry"),
        canvas=int(generated.record["canvas"]),
    )
    assert expected_svg.replace("#111111", "${fill}") in adopted.source


def test_adopt_refuses_digest_mismatch(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    generated = run_study(project, _FIXTURES / "circle.png")
    candidate_id = generated.candidates[0]["id"]
    destination = Path("designs/adopted-mark.design.ts")
    design_path = project / destination
    design_path.parent.mkdir(parents=True, exist_ok=True)
    design_path.write_text("// existing\n", encoding="utf-8")

    with pytest.raises(ReconstructionError) as excinfo:
        run_study_adopt(
            project,
            study_id=generated.studyId,
            candidate_id=candidate_id,
            destination=destination,
            expected_source_digest="0" * 64,
        )
    assert excinfo.value.code == "digest_mismatch"
    assert design_path.read_text(encoding="utf-8") == "// existing\n"

    # Matching digest allows overwrite.
    expected = sha256_hex("// existing\n")
    adopted = run_study_adopt(
        project,
        study_id=generated.studyId,
        candidate_id=candidate_id,
        destination=destination,
        expected_source_digest=expected,
    )
    assert "defineDesign" in adopted.source
    assert design_path.read_text(encoding="utf-8") == adopted.source


def test_evaluate_select_promote_do_not_write_design_source(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    generated = run_study(project, _FIXTURES / "circle.png")
    candidate_id = generated.candidates[0]["id"]
    before = _design_tree_snapshot(project)

    evaluated = run_study_evaluate(
        project, study_id=generated.studyId, candidate_id=candidate_id
    )
    assert candidate_id in evaluated.record["evaluations"]

    selected = run_study_select(
        project, study_id=generated.studyId, candidate_id=candidate_id
    )
    assert selected.record["selectedCandidateId"] == candidate_id

    promoted = run_study_promote(
        project, study_id=generated.studyId, candidate_id=candidate_id
    )
    assert promoted.record["promotion"]["status"] == "approved"
    assert promoted.record.get("adoption") in (None, {})

    assert _design_tree_snapshot(project) == before
    assert not (project / ADOPTED_DESIGN_RELATIVE).exists()


def test_generate_rejects_url_reference_before_path(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    with pytest.raises(ReconstructionError) as excinfo:
        run_study(project, "https://example.com/mark.png")
    assert excinfo.value.code == "invalid_request"
