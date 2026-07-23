import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  getDesign,
  listDesigns,
  listVariants,
  loadProject,
} from "@motif/project";
import { renderDesign } from "@motif/renderer";
import { describe, expect, it } from "vitest";

const exampleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)));

describe("adapters-storybook example", () => {
  it("loads story-fixture with Primary and Accent variants", async () => {
    const project = await loadProject(exampleRoot);
    const ids = listDesigns(project).map((design) => design.id);
    expect(ids).toEqual(["portable-fixture", "story-fixture"]);

    expect(
      listVariants(project, "story-fixture")
        .map((variant) => variant.id)
        .sort(),
    ).toEqual(["Accent", "Primary"]);

    expect(
      listVariants(project, "portable-fixture")
        .map((variant) => variant.id)
        .sort(),
    ).toEqual(["Night", "Primary"]);
  });

  it("renders story-fixture/Primary to SVG via storybook-csf", async () => {
    const project = await loadProject(exampleRoot);
    const design = getDesign(project, "story-fixture");
    expect(design).toBeDefined();
    if (design === undefined) {
      return;
    }

    const primary = design.variants.find((variant) => variant.id === "Primary");
    expect(primary).toBeDefined();

    const result = renderDesign({
      design: design.definition,
      ...(primary?.args !== undefined ? { variantArgs: primary.args } : {}),
    });

    expect(result.svg).toContain("<svg");
    expect(result.svg).toContain('fill="#3366ff"');
    expect(result.artifact.kind).toBe("vector");
    expect(result.artifact.hash.length).toBeGreaterThan(0);
  });
});
