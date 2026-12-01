"""Artifact qualification: stored bytes only; agent claims are not evidence."""

from __future__ import annotations

from pathlib import Path

from motif_server.persistence.artifacts import publish_object
from motif_server.qualification.artifact import qualify_stored_artifact

TINY_RECT_SVG = (
    b'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">'
    b'<rect x="1" y="2" width="8" height="6" fill="#000"/>'
    b"</svg>"
)


def test_logo_production_measures_ink_bounds_from_stored_svg(tmp_path: Path) -> None:
    published = publish_object(tmp_path, TINY_RECT_SVG)
    receipt = qualify_stored_artifact(
        tmp_path,
        published.sha256,
        "logo.production",
        {},
    )
    assert receipt["schemaVersion"] == 1
    assert receipt["policyId"] == "logo.production"
    assert receipt["artifactSha256"] == published.sha256
    assert receipt["passed"] is True
    assert receipt["missing"] == []
    assert len(receipt["measurements"]) == 1
    measurement = receipt["measurements"][0]
    assert measurement["name"] == "inkBounds"
    assert measurement["value"] == 8.0
    assert measurement["unit"] == "px"
    assert measurement["certainty"] == "exact"
    assert measurement["method"] == "stored-bytes"


def test_logo_symmetry_rejects_agent_claims(tmp_path: Path) -> None:
    published = publish_object(tmp_path, TINY_RECT_SVG)
    receipt = qualify_stored_artifact(
        tmp_path,
        published.sha256,
        "logo.symmetry",
        {"claims": ["symmetric"]},
    )
    assert receipt["passed"] is False
    assert receipt["missing"] == ["symmetry"]
    assert receipt["measurements"] == []


def test_logo_production_missing_object_fails_closed(tmp_path: Path) -> None:
    absent = "0" * 64
    receipt = qualify_stored_artifact(
        tmp_path,
        absent,
        "logo.production",
        {},
    )
    assert receipt["passed"] is False
    assert receipt["measurements"] == []
    missing_ink = "inkBounds" in receipt["missing"]
    missing_object = any(
        item.get("code") == "qualify.missing-object"
        for item in receipt["diagnostics"]
        if isinstance(item, dict)
    )
    assert missing_ink or missing_object
