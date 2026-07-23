import { describe, expect, it } from "vitest";
import { renderDesign } from "@motif/renderer";

import { defineSvelteDesign, ensureSvgDocument } from "./index.ts";

describe("@motif/adapter-svelte", () => {
  it("normalizes SVG documents", () => {
    const svg = ensureSvgDocument('<svg width="10" height="10"><rect/></svg>');
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it("defines and renders a Motif Svelte design from SVG string", () => {
    const design = defineSvelteDesign<{ fill: string }>({
      id: "svelte-mark",
      title: "Svelte Mark",
      canvas: { width: 32, height: 32 },
      args: { fill: { type: "color", default: "#112233" } },
      component: (args) =>
        `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="${args.fill}"/></svg>`,
    });
    const result = renderDesign({
      design,
      variantArgs: { fill: "#aabbcc" },
    });
    expect(result.svg).toContain("#aabbcc");
  });
});
