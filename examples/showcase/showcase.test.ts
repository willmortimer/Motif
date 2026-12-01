import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  getDesign,
  listBoards,
  listDesigns,
  listVariants,
  loadProject,
  resolveSelector,
} from "@motif/project";
import { renderDesign, validateSvg } from "@motif/renderer";
import { describe, expect, it } from "vitest";

const exampleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)));

describe("showcase example", () => {
  it("loads mark, field, badge, review board, matrix, and tag selectors", async () => {
    const project = await loadProject(exampleRoot);
    expect(listDesigns(project).map((d) => d.id).sort()).toEqual([
      "north-badge",
      "north-field",
      "north-mark",
    ]);
    expect(listBoards(project).map((b) => b.id)).toContain("north-review");
    expect(project.config.exports?.mark?.source).toBe("north-mark/aurora");
    expect(project.config.hostIntegration?.aliases?.["@north"]).toContain(
      "showcase",
    );

    const mark = getDesign(project, "north-mark");
    expect(mark?.definition.adapter).toBe("svg-string");
    expect(mark?.definition.policies).toEqual(["logo"]);

    const badge = getDesign(project, "north-badge");
    expect(badge?.definition.adapter).toBe("raw-svg");

    const review = project.boards.get("north-review");
    expect(review?.definition.dependencies).toEqual([
      "north-mark",
      "north-field",
      "north-badge",
    ]);

    const named = listVariants(project, "north-mark")
      .map((v) => v.id)
      .filter((id) => !id.startsWith("AccentStudy/"))
      .sort();
    expect(named).toEqual(["aurora", "ember", "ink"]);

    const matrixCells = listVariants(project, "north-mark").filter((v) =>
      v.id.startsWith("AccentStudy/"),
    );
    expect(matrixCells.length).toBe(3);

    const hero = resolveSelector(project, "tag:hero");
    expect(hero.matches.length).toBeGreaterThan(0);
  });

  it("renders north-mark/aurora and deterministic north-field/primary", async () => {
    const project = await loadProject(exampleRoot);
    const mark = getDesign(project, "north-mark");
    const field = getDesign(project, "north-field");
    expect(mark && field).toBeTruthy();
    if (!mark || !field) {
      return;
    }

    const aurora = mark.variants.find((v) => v.id === "aurora");
    const markResult = renderDesign({
      design: mark.definition,
      ...(aurora?.args !== undefined ? { variantArgs: aurora.args } : {}),
      request: { seed: aurora?.seed ?? 0 },
    });
    expect(markResult.svg).toContain("#38bdf8");
    expect(markResult.artifact.kind).toBe("vector");

    if (markResult.svg) {
      const report = validateSvg(markResult.svg, {
        strictExternalRefs: true,
        strictRaster: true,
      });
      expect(report.ok).toBe(true);
    }

    const primary = field.variants.find((v) => v.id === "primary");
    const a = renderDesign({
      design: field.definition,
      ...(primary?.args !== undefined ? { variantArgs: primary.args } : {}),
      request: { seed: primary?.seed ?? 42 },
    });
    const b = renderDesign({
      design: field.definition,
      ...(primary?.args !== undefined ? { variantArgs: primary.args } : {}),
      request: { seed: primary?.seed ?? 42 },
    });
    expect(a.artifact.hash).toBe(b.artifact.hash);
    expect(a.svg).toContain("<circle");
  });
});
