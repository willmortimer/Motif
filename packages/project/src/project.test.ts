import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  getDesign,
  getIdentity,
  listBoards,
  listDesigns,
  listIdentities,
  listVariants,
  loadProject,
  resolveSelector,
} from "./index.ts";

const fixtureRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures/basic",
);

describe("loadProject", () => {
  it("discovers designs, variants, and boards from the basic fixture", async () => {
    const project = await loadProject(fixtureRoot);

    expect(project.root).toBe(fixtureRoot);
    expect(project.configPath).toBe(
      path.join(fixtureRoot, "motif.config.ts"),
    );
    expect(project.cacheDir).toBe(path.join(fixtureRoot, ".motif/cache"));
    expect(project.outputDir).toBe(path.join(fixtureRoot, ".motif/output"));

    const designs = listDesigns(project);
    expect(designs.map((design) => design.id)).toEqual(["hello", "icon"]);

    const hello = getDesign(project, "hello");
    expect(hello?.title).toBe("Hello");
    expect(hello?.sourcePath).toBe("designs/hello.design.ts");

    const icon = getDesign(project, "icon");
    expect(icon?.definition.adapter).toBe("raw-svg");
    expect(icon?.sourcePath).toBe("designs/icon.svg");

    const helloVariants = listVariants(project, "hello");
    expect(helloVariants.map((variant) => variant.id).sort()).toEqual([
      "ColorStudy/color-#111111",
      "ColorStudy/color-#222222",
      "Primary",
      "muted",
    ]);

    expect(listVariants(project, "icon")).toEqual([]);

    const boards = listBoards(project);
    expect(boards).toEqual([
      {
        id: "theme",
        title: "Theme Board",
        sourcePath: "designs/boards/theme.board.ts",
      },
    ]);

    expect(listIdentities(project)).toEqual([
      {
        id: "kage",
        title: "Kage",
        sourcePath: "designs/kage.identity.ts",
      },
    ]);

    const kage = getIdentity(project, "kage");
    expect(kage?.definition.marks.primary).toBe("hello/Primary");
  });
});

describe("resolveSelector", () => {
  it("resolves design/variant to 0 or 1 match", async () => {
    const project = await loadProject(fixtureRoot);

    expect(resolveSelector(project, "hello/Primary").matches).toHaveLength(1);
    expect(resolveSelector(project, "hello/Primary").matches[0]).toMatchObject({
      designId: "hello",
      variantId: "Primary",
    });
    expect(resolveSelector(project, "hello").matches).toEqual([]);
    expect(resolveSelector(project, "hello/missing").matches).toEqual([]);
    expect(resolveSelector(project, "missing/Primary").matches).toEqual([]);
  });

  it("resolves tag and status across designs", async () => {
    const project = await loadProject(fixtureRoot);

    expect(
      resolveSelector(project, "tag:hero").matches.map((match) => match.variantId),
    ).toEqual(["Primary"]);

    expect(
      resolveSelector(project, "tag:brand").matches.map((match) => ({
        designId: match.designId,
        variantId: match.variantId,
      })),
    ).toEqual([
      { designId: "hello", variantId: "muted" },
      { designId: "hello", variantId: "Primary" },
    ]);

    expect(
      resolveSelector(project, "status:candidate").matches.map(
        (match) => match.variantId,
      ),
    ).toEqual(["muted"]);

    expect(
      resolveSelector(project, "status:exploratory").matches.map(
        (match) => match.variantId,
      ),
    ).toEqual(["ColorStudy/color-#111111", "ColorStudy/color-#222222"]);
  });
});
