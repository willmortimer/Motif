import { describe, expect, it } from "vitest";

import { adaptRenderOutput, resolveAdapterId } from "@motif/renderer";

import { renderSatoriCard, renderToSvg } from "./index.ts";

describe("@motif/adapter-satori", () => {
  it("renders a non-empty SVG document", async () => {
    const svg = await renderToSvg(
      {
        type: "div",
        props: {
          style: {
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#0f172a",
            color: "#e2e8f0",
            fontSize: 24,
            fontFamily: "Inter",
          },
          children: "Motif",
        },
      },
      { width: 160, height: 80 },
    );

    expect(svg.trim().startsWith("<svg")).toBe(true);
    expect(svg.length).toBeGreaterThan(64);
  });

  it("registers as the satori adapter id", async () => {
    expect(resolveAdapterId("satori")).toBe("satori");
    expect(resolveAdapterId("adapter-satori")).toBe("satori");
    const svg = await renderSatoriCard({
      width: 120,
      height: 60,
      label: "Hi",
    });
    expect(adaptRenderOutput(svg, "satori")).toBe(svg.trim());
  });
});
