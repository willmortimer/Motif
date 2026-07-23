import { describe, expect, it } from "vitest";

import { defineBoard, defineDesign } from "@motif/core";

import {
  collectPaletteSwatches,
  composeBrandThemeBoard,
  composeContactSheetBoard,
  composeIdentityComparisonBoard,
  renderBoard,
  renderDesign,
} from "../index.ts";

const hello = defineDesign({
  id: "hello",
  title: "Hello",
  adapter: "svg-string",
  canvas: { width: 100, height: 100 },
  args: {
    color: { type: "color", default: "#000000" },
    accent: { type: "color", default: "#3366ff" },
  },
  render(ctx) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect fill="${ctx.args.color}" width="100" height="100"/></svg>`;
  },
});

describe("board composers", () => {
  it("brand-theme includes hex swatch labels and ladder sizes", () => {
    const mark = renderDesign({
      design: hello,
      variantArgs: { color: "#ff0000" },
    });
    expect(mark.svg).toBeDefined();
    const svg = composeBrandThemeBoard({
      title: "Hello",
      designId: "hello",
      markSvg: mark.svg!,
      swatches: collectPaletteSwatches(hello, { color: "#ff0000" }),
    });

    expect(svg).toContain("<svg");
    expect(svg).toContain("#ff0000");
    expect(svg).toContain("#3366ff");
    expect(svg).toContain("124px");
    expect(svg).toContain("84px");
    expect(svg).toContain("52px");
    expect(svg).toContain("Monochrome");
    expect(svg).toContain("Lockup");
    expect(svg.length).toBeGreaterThan(200);
  });

  it("contact-sheet grids variants", () => {
    const primary = renderDesign({
      design: hello,
      variantArgs: { color: "#ff0000" },
    });
    const muted = renderDesign({
      design: hello,
      variantArgs: { color: "#888888" },
    });
    expect(primary.svg).toBeDefined();
    expect(muted.svg).toBeDefined();
    const svg = composeContactSheetBoard({
      title: "Hello",
      designId: "hello",
      cells: [
        { id: "Primary", svg: primary.svg! },
        { id: "muted", svg: muted.svg! },
      ],
    });

    expect(svg).toContain("Primary");
    expect(svg).toContain("muted");
    expect(svg).toContain("2 variants");
  });

  it("identity-comparison places panels side by side", () => {
    const left = renderDesign({
      design: hello,
      variantArgs: { color: "#ff0000" },
    });
    const right = renderDesign({
      design: hello,
      variantArgs: { color: "#3366ff" },
    });
    expect(left.svg).toBeDefined();
    expect(right.svg).toBeDefined();
    const svg = composeIdentityComparisonBoard({
      panels: [
        {
          designId: "hello",
          title: "Hello",
          variantId: "Primary",
          svg: left.svg!,
        },
        {
          designId: "hello",
          title: "Accent",
          variantId: "accent",
          svg: right.svg!,
        },
      ],
    });

    expect(svg).toContain("2-up comparison");
    expect(svg).toContain("hello/Primary");
    expect(svg).toContain("hello/accent");
  });
});

describe("renderBoard", () => {
  it("renders a project board via artifact()", async () => {
    const board = defineBoard({
      id: "theme",
      title: "Theme",
      adapter: "svg-string",
      canvas: { width: 400, height: 200 },
      async render({ artifact }) {
        const mark = await artifact("hello", "Primary");
        if (!mark.svg) {
          throw new Error("missing svg");
        }
        return composeBrandThemeBoard({
          title: "Theme",
          designId: "hello",
          markSvg: mark.svg,
          swatches: [{ name: "color", hex: "#ff0000" }],
        });
      },
    });

    const result = await renderBoard({
      board,
      designs: new Map([
        [
          "hello",
          {
            definition: hello,
            variants: [{ id: "Primary", args: { color: "#ff0000" } }],
          },
        ],
      ]),
    });

    expect(result.svg).toContain("#ff0000");
    expect(result.artifact.width).toBe(1200);
    expect(result.artifact.hash).toMatch(/^[a-f0-9]{64}$/);
  });
});
