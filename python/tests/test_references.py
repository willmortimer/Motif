"""Persistent reference registry, packs, and study linkage."""

from __future__ import annotations

import base64
from pathlib import Path

import pytest

from motif_server.persistence.jsonutil import sha256_hex
from motif_server.references.errors import ReferenceError
from motif_server.persistence.references import (
    get_reference,
    list_references,
    register_reference,
)
from motif_server.reconstruction import run_study
from motif_server.references.pack import load_reference_pack

# 1x1 opaque PNG.
_PNG_BYTES = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)
_REPO = Path(__file__).resolve().parents[2]
_FIXTURES = _REPO / "fixtures" / "reconstruction"


def test_register_survives_new_connection(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    digest = sha256_hex(_PNG_BYTES)

    created = register_reference(
        project,
        id="primary-concept",
        data=_PNG_BYTES,
        media_type="image/png",
        role="symbol",
        importance="primary",
        group="kage",
        description="Primary symbol reference",
        pack_id=None,
        kind="original",
    )
    assert created["id"] == "primary-concept"
    assert created["sha256"] == digest
    assert created["kind"] == "original"

    # New connection (new open_project call) must still see the row + digest.
    again = get_reference(project, "primary-concept")
    assert again is not None
    assert again["sha256"] == digest
    assert again["mediaType"] == "image/png"
    assert list_references(project) == [again]

    replay = register_reference(
        project,
        id="primary-concept",
        data=_PNG_BYTES,
        media_type="image/png",
        role="symbol",
        importance="primary",
        group="kage",
        description="Primary symbol reference",
    )
    assert replay["id"] == "primary-concept"
    assert replay["sha256"] == digest

    second = register_reference(
        project,
        id="different-id",
        data=_PNG_BYTES,
        media_type="image/png",
        role="context",
        importance="advisory",
        group="kage",
        description="Same bytes, different semantic row",
    )
    assert second["id"] == "different-id"
    assert second["sha256"] == digest
    assert {row["id"] for row in list_references(project)} == {
        "primary-concept",
        "different-id",
    }


def test_pack_with_one_file_registers_one_original(tmp_path: Path) -> None:
    project = tmp_path / "project"
    refs = project / "references"
    refs.mkdir(parents=True)
    (refs / "primary.png").write_bytes(_PNG_BYTES)
    pack_path = project / "pack.yaml"
    pack_path.write_text(
        "\n".join(
            [
                "id: kage-identity-study",
                "identity: kage",
                "brief: Develop a restrained security identity.",
                "references:",
                "  - id: primary-concept",
                "    file: references/primary.png",
                "    role: symbol",
                "    importance: primary",
                "    preserve:",
                "      - silhouette",
                "",
            ]
        ),
        encoding="utf-8",
    )

    result = load_reference_pack(project, pack_path)
    assert result["pack"]["id"] == "kage-identity-study"
    assert len(result["pack"]["references"]) == 1
    assert len(result["references"]) == 1
    record = result["references"][0]
    assert record["id"] == "primary-concept"
    assert record["kind"] == "original"
    assert record["packId"] == "kage-identity-study"
    assert record["sha256"] == sha256_hex(_PNG_BYTES)
    assert list_references(project) == [record]


def test_pack_missing_file_fails(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    pack_path = project / "pack.yaml"
    pack_path.write_text(
        "\n".join(
            [
                "id: kage-identity-study",
                "identity: kage",
                "brief: Develop a restrained security identity.",
                "references:",
                "  - id: missing-mark",
                "    file: references/missing.png",
                "    role: symbol",
                "    importance: primary",
                "",
            ]
        ),
        encoding="utf-8",
    )

    with pytest.raises(ReferenceError, match="was not found"):
        load_reference_pack(project, pack_path)


def test_study_reference_id_stays_unadopted(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    reference = _FIXTURES / "circle.png"
    result = run_study(project, reference, reference_id="primary-concept")

    assert result.record["referenceId"] == "primary-concept"
    assert result.record.get("adopted") is False
    assert result.record.get("adoption") is None
