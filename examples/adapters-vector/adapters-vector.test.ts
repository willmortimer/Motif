import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { loadProject, resolveSelector } from "@motif/project";
import { renderDesign } from "@motif/renderer";

describe("adapters-vector fixtures", () => {
  it("renders paper / svgjs / satori Default variants to SVG", async () => {
    const root = fileURLToPath(new URL(".", import.meta.url));
    const project = await loadProject(root);
    const selectors = [
      "paper-mark/Default",
      "svgjs-mark/Default",
      "satori-card/Default",
    ] as const;

    for (const selector of selectors) {
      const match = resolveSelector(project, selector).matches[0];
      expect(match, selector).toBeDefined();
      if (!match) {
        continue;
      }
      const rendered = renderDesign({
        design: match.design.definition,
        ...(match.variant.args !== undefined
          ? { variantArgs: match.variant.args }
          : {}),
        request: {
          designId: match.designId,
          variantId: match.variantId,
        },
      });
      expect(rendered.svg?.trim().startsWith("<svg")).toBe(true);
      expect((rendered.svg ?? "").length).toBeGreaterThan(32);
    }
  });
});
