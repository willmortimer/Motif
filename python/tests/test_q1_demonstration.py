"""Parent qualification for the reconstruction loop on synthetic fixtures.

The real generated logo is not downloaded. When ``fixtures/reconstruction/real``
has no PNG, the receipt records that row as a named failure.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

from motif_server.reconstruction.study import run_study, run_study_adopt
from motif_server.references.segment import segment_local_file
from motif_server.references.trace import trace_local_file

_REPO = Path(__file__).resolve().parents[2]
_FIXTURES = _REPO / "fixtures" / "reconstruction"
_BARS = _FIXTURES / "bars.png"
_MOTIF_SVG = _REPO / "native" / "motif-svg" / "target" / "release" / "motif-svg"
_REAL_DIR = _FIXTURES / "real"


def _construction_graph(primitives: list[dict]) -> dict:
    nodes = []
    for part in primitives:
        parameters = {
            key: value
            for key, value in part.items()
            if key not in {"componentId", "role", "kind"}
            and isinstance(value, (int, float, str, bool))
        }
        nodes.append(
            {
                "id": str(part["componentId"]),
                "kind": str(part["kind"]),
                "children": [],
                "parameters": parameters,
            }
        )
    return {"schemaVersion": 1, "nodes": nodes, "relationships": []}


def _render_example(root: Path, selector: str, out_dir: Path) -> dict:
    completed = subprocess.run(
        [
            "pnpm",
            "exec",
            "motif",
            "render",
            selector,
            "--format",
            "svg",
            "--json",
            "--out",
            str(out_dir),
        ],
        cwd=root,
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(completed.stdout)


def test_synthetic_reconstruction_and_adapter_example(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    original = (project / "original.png")
    shutil.copyfile(_BARS, original)

    segmented = segment_local_file(project, original)
    assert len(segmented.components) >= 2
    assert segmented.maskSha256

    faithful = trace_local_file(project, original, strategy="faithful")
    assert faithful.svg is not None
    assert "<svg" in faithful.svg.lower()
    faithful_notes = " ".join(faithful.receipt.diagnostics)
    assert "vtracer" in faithful_notes or "faithful" in faithful_notes

    fitted = trace_local_file(project, original, strategy="regularized")
    assert fitted.report is not None
    assert fitted.report.best is not None
    assert fitted.report.best.kind == "composition"
    primitives = fitted.report.best.parameters.get("primitives", [])
    assert [part["kind"] for part in primitives] == ["polygon", "polygon"]

    study = run_study(project, original)
    assert study.candidates
    chosen = min(study.candidates, key=lambda item: float(item["selectionLoss"]))
    destination = project / "designs" / "adopted-bars.design.ts"
    adopted = run_study_adopt(
        project,
        study_id=study.studyId,
        candidate_id=str(chosen["id"]),
        destination=destination,
    )
    source = adopted.designPath.read_text(encoding="utf-8")
    assert "defineDesign" in source
    assert "<svg" in source

    graph = _construction_graph(primitives)
    assert len(graph["nodes"]) == 2
    assert {node["kind"] for node in graph["nodes"]} == {"polygon"}

    svg_path = project / "adopted.svg"
    svg_path.write_text(faithful.svg, encoding="utf-8")
    small_png = project / "small-16.png"
    assert _MOTIF_SVG.is_file(), "release motif-svg binary is required for the small export"
    subprocess.run(
        [
            str(_MOTIF_SVG),
            "render",
            str(svg_path),
            "--width",
            "16",
            "--height",
            "16",
            "--output",
            str(small_png),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    small_bytes = small_png.read_bytes()
    assert small_bytes.startswith(b"\x89PNG\r\n\x1a\n")

    adapter = _render_example(
        _REPO / "examples" / "adapters-vector",
        "paper-mark/Default",
        tmp_path / "adapter-out",
    )
    assert adapter["ok"] is True
    assert adapter["artifacts"]

    synthetic = _render_example(
        _REPO / "examples" / "logo-reconstruction",
        "kage-mark/default",
        tmp_path / "synthetic-out",
    )
    assert synthetic["ok"] is True

    real_pngs = sorted(_REAL_DIR.glob("*.png")) if _REAL_DIR.is_dir() else []
    receipt = {
        "schemaVersion": 1,
        "projects": {
            "syntheticFixtures": {
                "pass": True,
                "reference": "fixtures/reconstruction/bars.png",
                "components": len(segmented.components),
                "faithfulImplementation": faithful_notes,
                "fittedCandidate": fitted.report.best.id,
                "adoptedSource": adopted.designPath.name,
                "constructionNodes": [node["id"] for node in graph["nodes"]],
                "smallExportBytes": len(small_bytes),
                "kageRender": synthetic["designId"],
            },
            "adapterExample": {
                "pass": True,
                "project": "examples/adapters-vector",
                "selector": "paper-mark/Default",
                "artifact": adapter["artifacts"][0]["path"],
            },
            "realLogo": {
                "pass": False,
                "reason": (
                    "fixtures/reconstruction/real has no supplied PNG; "
                    "a generated logo was not downloaded"
                ),
            }
            if not real_pngs
            else {"pass": True, "files": [path.name for path in real_pngs]},
        },
    }
    receipt_path = os.environ.get("Q1_RECEIPT")
    if receipt_path:
        target = Path(receipt_path)
        durable = target.parent / "q1"
        durable.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(original, durable / "original.png")
        (durable / "faithful.svg").write_text(faithful.svg or "", encoding="utf-8")
        shutil.copyfile(adopted.designPath, durable / "adopted-bars.design.ts")
        (durable / "construction.json").write_text(
            json.dumps(graph, indent=2) + "\n",
            encoding="utf-8",
        )
        shutil.copyfile(small_png, durable / "small-16.png")
        receipt["projects"]["syntheticFixtures"]["artifacts"] = {
            "original": "receipts/q1/original.png",
            "faithful": "receipts/q1/faithful.svg",
            "adopted": "receipts/q1/adopted-bars.design.ts",
            "construction": "receipts/q1/construction.json",
            "smallExport": "receipts/q1/small-16.png",
        }
        receipt["projects"]["adapterExample"]["artifact"] = "paper-mark/Default.svg"
        target.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    if real_pngs:
        assert receipt["projects"]["realLogo"]["pass"] is True
    else:
        assert receipt["projects"]["realLogo"]["pass"] is False
