import { describe, expect, it } from "vitest";
import { renderDesign } from "@motif/renderer";

import { defineSolidDesign, ensureSvgDocument } from "./index.ts";

describe("@motif/adapter-solid", () => {
  it("normalizes SVG documents", () => {
    expect(ensureSvgDocument('<svg width="1" height="1"/>')).toContain("xmlns=");
  });

  it("defines and renders a Motif Solid design from SVG string", () => {
    const design = defineSolidDesign<{ fill: string }>({
      id: "solid-mark",
      title: "Solid Mark",
      canvas: { width: 32, height: 32 },
      args: { fill: { type: "color", default: "#112233" } },
      component: (args) =>
        `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="${args.fill}"/></svg>`,
    });
    const result = renderDesign({
      design,
      variantArgs: { fill: "#99aa00" },
    });
    expect(result.svg).toContain("#99aa00");
  });
});
