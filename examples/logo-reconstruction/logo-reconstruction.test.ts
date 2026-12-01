import path from "node:path";
import { fileURLToPath } from "node:url";

import { getDesign, loadProject } from "@motif/project";
import { renderDesign } from "@motif/renderer";
import { describe, expect, it } from "vitest";

const exampleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)));

const FULL_CANVAS_PAPER_RECT =
  /<rect[^>]*width="256"[^>]*height="256"[^>]*fill="[^"]+"/;

function paintedSvg(svg: string): string {
  return svg.replace(/<defs>[\s\S]*?<\/defs>/g, "");
}

describe("logo-reconstruction kage-mark", () => {
  it("default master variant omits a full-canvas paper field", async () => {
    const project = await loadProject(exampleRoot);
    const design = getDesign(project, "kage-mark");
    expect(design).toBeDefined();

    const { svg } = renderDesign({
      design: design!.definition,
      variantArgs: {},
    });

    expect(svg).toBeDefined();
    const painted = paintedSvg(svg!);
    expect(painted).not.toMatch(FULL_CANVAS_PAPER_RECT);
    expect(painted).not.toContain("#F7F4EC");
  });

  it("presentation variant may include the paper field", async () => {
    const project = await loadProject(exampleRoot);
    const design = getDesign(project, "kage-mark");
    expect(design).toBeDefined();

    const { svg } = renderDesign({
      design: design!.definition,
      variantArgs: { surface: true },
    });

    expect(svg).toMatch(FULL_CANVAS_PAPER_RECT);
  });
});