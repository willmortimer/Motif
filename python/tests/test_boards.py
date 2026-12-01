"""Board render publishes stable sha256 digests."""

from __future__ import annotations

import shutil
from pathlib import Path

import pytest

from motif_server.api.boards import BoardRenderError, render_board
from motif_server.persistence.artifacts import read_object_bytes

_REPO = Path(__file__).resolve().parents[2]
_SHOWCASE = _REPO / "examples" / "showcase"


def _node_available() -> bool:
    return shutil.which("node") is not None


@pytest.mark.skipif(not _node_available(), reason="node is required")
@pytest.mark.skipif(not _SHOWCASE.is_dir(), reason="showcase example missing")
def test_board_render_sha256_is_stable() -> None:
    board_id = "north-review"
    root = _SHOWCASE.resolve()
    first = render_board(root, board_id=board_id)
    second = render_board(root, board_id=board_id)
    assert first["ok"] is True
    assert second["ok"] is True
    assert first["sha256"] == second["sha256"]
    digest = first["sha256"]
    stored = read_object_bytes(root, digest)
    assert stored is not None
    assert stored.decode("utf-8").startswith("<svg")


def test_board_render_rejects_missing_board(tmp_path: Path) -> None:
    if not _node_available():
        pytest.skip("node is required")
    with pytest.raises(BoardRenderError) as exc:
        render_board(tmp_path, board_id="missing-board")
    assert exc.value.code == "render_failed"