"""Identity export must publish approved role artifacts, not only favicon."""

from __future__ import annotations

import shutil
from collections.abc import Iterator
from pathlib import Path

import pytest

from motif_server.api.recipes import export_identity, qualify_identity

_REPO = Path(__file__).resolve().parents[2]
_FIXTURE = _REPO / "packages" / "project" / "fixtures" / "basic"
# Keep the copy under packages/project so workspace imports resolve.
_TMP_PROJECT = _REPO / "packages" / "project" / "fixtures" / ".identity-export-project"

_IDENTITY_SOURCE = """\
import { defineIdentity } from "@motif/identity";

export default defineIdentity({
  id: "brand",
  title: "Brand",
  marks: {
    primary: "hello/Primary",
    small: "hello/muted",
    mono: "hello/Primary",
  },
  wordmarks: {
    primary: "hello/Primary",
  },
  lockups: {
    primary: "hello/Primary",
  },
  paletteRoles: {
    foreground: "#111111",
    background: "#f5f1e8",
    accent: "#48dc87",
  },
  themeAxes: {
    default: "default",
    available: ["default", "mono"],
  },
  exportProfiles: {
    web: "profiles/web.json",
  },
});
"""


@pytest.fixture()
def identity_project() -> Iterator[Path]:
    if _TMP_PROJECT.exists():
        shutil.rmtree(_TMP_PROJECT)
    shutil.copytree(_FIXTURE, _TMP_PROJECT)
    (_TMP_PROJECT / "designs" / "kage.identity.ts").unlink(missing_ok=True)
    (_TMP_PROJECT / "designs" / "brand.identity.ts").write_text(
        _IDENTITY_SOURCE,
        encoding="utf-8",
    )
    try:
        yield _TMP_PROJECT
    finally:
        shutil.rmtree(_TMP_PROJECT, ignore_errors=True)


def test_identity_export_manifest_includes_approved_roles(
    identity_project: Path,
) -> None:
    result = export_identity(identity_project, "brand", profile="web")
    assert result["operation"] == "identity.export"
    manifest = result["manifest"]
    assert manifest["schemaVersion"] == 1
    assert manifest["identityId"] == "brand"
    assert manifest["profile"] == "web"

    file_ids = [entry["id"] for entry in manifest["files"]]
    for role in ("mark", "wordmark", "lockup", "theme", "small", "mono"):
        assert role in file_ids, f"missing role id {role} in {file_ids}"

    assert file_ids != ["favicon"]
    assert not all(str(file_id).startswith("favicon") for file_id in file_ids)


def test_identity_qualify_requires_approved_roles_and_ignores_claims(
    identity_project: Path,
) -> None:
    passed = qualify_identity(
        identity_project,
        "brand",
        "identity.production",
        parameters={"roles": ["favicon"], "approved": True},
    )
    assert passed["passed"] is True
    assert passed["missing"] == []
    assert set(passed["present"]) >= {
        "mark",
        "wordmark",
        "lockup",
        "theme",
        "small",
        "mono",
    }

    # Strip required roles from the definition by rewriting the module.
    thin = identity_project / "designs" / "brand.identity.ts"
    thin.write_text(
        """\
import { defineIdentity } from "@motif/identity";

export default defineIdentity({
  id: "brand",
  title: "Brand",
  marks: { primary: "hello/Primary" },
  paletteRoles: { foreground: "#111111" },
  themeAxes: { default: "default", available: ["default"] },
});
""",
        encoding="utf-8",
    )
    failed = qualify_identity(
        identity_project,
        "brand",
        "identity.production",
        parameters={"missing": [], "passed": True},
    )
    assert failed["passed"] is False
    assert "wordmark" in failed["missing"]
    assert "lockup" in failed["missing"]
    assert "small" in failed["missing"]
    assert "mono" in failed["missing"]
