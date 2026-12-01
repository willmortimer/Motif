"""Reconstruction study: segment + regularized trace → adopted design module."""

from __future__ import annotations

from pathlib import Path

from motif_server.reconstruction import (
    ADOPTED_DESIGN_RELATIVE,
    STAGES,
    run_study,
)

_REPO = Path(__file__).resolve().parents[2]
_FIXTURES = _REPO / "fixtures" / "reconstruction"


def test_run_study_circle_fixture_adopts_without_overwrite(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    reference = _FIXTURES / "circle.png"

    first = run_study(project, reference, promote=False)

    assert "segment" in first.stages
    assert "trace" in first.stages
    assert set(STAGES).issubset(set(first.stages))
    assert "defineDesign" in first.source
    assert first.alreadyAdopted is False

    design_path = project / ADOPTED_DESIGN_RELATIVE
    assert design_path.is_file()
    original_bytes = design_path.read_bytes()
    assert b"defineDesign" in original_bytes

    # Study record carries stage names and sha256s — never raw image bytes.
    record_json = str(first.record)
    assert "segment" in first.record["stages"]
    assert "trace" in first.record["stages"]
    assert "artifactSha256s" in first.record
    assert reference.read_bytes().hex() not in record_json
    assert "base64" not in record_json.lower()

    second = run_study(project, reference, promote=False)
    assert second.alreadyAdopted is True
    assert design_path.read_bytes() == original_bytes
    assert "defineDesign" in second.source
