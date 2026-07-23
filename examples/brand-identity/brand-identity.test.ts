import path from "node:path";
import { fileURLToPath } from "node:url";

import { listDesigns, listVariants, loadProject } from "@motif/project";
import { describe, expect, it } from "vitest";

const exampleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)));

describe("brand-identity example", () => {
  it("loadProject finds Home Signal and Home Directory designs", async () => {
    const project = await loadProject(exampleRoot);
    const ids = listDesigns(project).map((design) => design.id);
    expect(ids).toEqual(["tilde-home-directory", "tilde-home-signal"]);

    expect(
      listVariants(project, "tilde-home-signal")
        .map((variant) => variant.id)
        .sort(),
    ).toEqual(["amber", "cobalt", "cyan", "mint", "orchid"]);

    expect(
      listVariants(project, "tilde-home-directory")
        .map((variant) => variant.id)
        .sort(),
    ).toEqual(["cobalt-portal", "cut-threshold", "prompt-emerges"]);
  });
});
