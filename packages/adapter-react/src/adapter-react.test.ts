import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderDesign } from "@motif/renderer";

import { defineReactDesign, renderReactToSvg } from "./index.ts";

describe("@motif/adapter-react", () => {
  it("SSR-renders an SVG root element", () => {
    const svg = renderReactToSvg(
      createElement(
        "svg",
        {
          xmlns: "http://www.w3.org/2000/svg",
          width: 40,
          height: 40,
          viewBox: "0 0 40 40",
        },
        createElement("rect", { width: 40, height: 40, fill: "#3366ff" }),
      ),
    );
    expect(svg).toContain("<svg");
    expect(svg).toContain("#3366ff");
  });

  it("defines and renders a Motif React design", () => {
    const design = defineReactDesign<{ fill: string }>({
      id: "react-mark",
      title: "React Mark",
      canvas: { width: 32, height: 32 },
      args: { fill: { type: "color", default: "#112233" } },
      component: (args) =>
        createElement(
          "svg",
          {
            xmlns: "http://www.w3.org/2000/svg",
            width: 32,
            height: 32,
          },
          createElement("circle", {
            cx: 16,
            cy: 16,
            r: 12,
            fill: args.fill,
          }),
        ),
    });

    const result = renderDesign({
      design,
      variantArgs: { fill: "#ff5500" },
    });
    expect(result.svg).toContain("#ff5500");
    expect(result.artifact.kind).toBe("vector");
  });
});
