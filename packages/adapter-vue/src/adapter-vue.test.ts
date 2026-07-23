import { describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";
import { renderDesign } from "@motif/renderer";

import { defineVueDesign, renderVueToSvg } from "./index.ts";

describe("@motif/adapter-vue", () => {
  it("SSR-renders an SVG root component", async () => {
    const Comp = defineComponent({
      props: { fill: { type: String, required: true } },
      setup(props) {
        return () =>
          h(
            "svg",
            {
              xmlns: "http://www.w3.org/2000/svg",
              width: 40,
              height: 40,
            },
            [h("rect", { width: 40, height: 40, fill: props.fill })],
          );
      },
    });
    const svg = await renderVueToSvg(Comp, { fill: "#00aa88" });
    expect(svg).toContain("#00aa88");
  });

  it("defines and renders a Motif Vue design from SVG string", () => {
    const design = defineVueDesign<{ fill: string }>({
      id: "vue-mark",
      title: "Vue Mark",
      canvas: { width: 32, height: 32 },
      args: { fill: { type: "color", default: "#112233" } },
      component: (args) =>
        `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="12" fill="${args.fill}"/></svg>`,
    });
    const result = renderDesign({
      design,
      variantArgs: { fill: "#ff5500" },
    });
    expect(result.svg).toContain("#ff5500");
  });
});
