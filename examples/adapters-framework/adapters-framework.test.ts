import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  getDesign,
  listBoards,
  listDesigns,
  loadProject,
} from "@motif/project";
import { renderDesign } from "@motif/renderer";
import { describe, expect, it } from "vitest";

const exampleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)));

describe("adapters-framework example", () => {
  it("loads framework marks and board dependencies", async () => {
    const project = await loadProject(exampleRoot);
    expect(listDesigns(project).map((d) => d.id).sort()).toEqual([
      "react-mark",
      "solid-mark",
      "svelte-mark",
      "vue-mark",
    ]);
    const board = listBoards(project).find((b) => b.id === "framework-sheet");
    expect(board).toBeDefined();
    const loaded = project.boards.get("framework-sheet");
    expect(loaded?.definition.dependencies).toEqual([
      "react-mark",
      "vue-mark",
      "svelte-mark",
      "solid-mark",
    ]);
    expect(project.config.hostIntegration?.mode).toBe("explicit");
    expect(project.config.hostIntegration?.aliases?.["@fw"]).toContain(
      "adapters-framework",
    );
  });

  it("renders react-mark/Primary via adapter-react", async () => {
    const project = await loadProject(exampleRoot);
    const design = getDesign(project, "react-mark");
    expect(design).toBeDefined();
    if (design === undefined) {
      return;
    }
    const primary = design.variants.find((v) => v.id === "Primary");
    const result = renderDesign({
      design: design.definition,
      ...(primary?.args !== undefined ? { variantArgs: primary.args } : {}),
    });
    expect(result.svg).toContain("#2563eb");
    expect(result.artifact.kind).toBe("vector");
  });
});
