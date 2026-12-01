import { describe, expect, it } from "vitest";

import {
  buildDesignRenderRequest,
  pickConstructionArtifactSha256,
} from "./service-render.ts";
import type { GalleryDesign } from "./types.ts";

const design: GalleryDesign = {
  id: "mark",
  title: "Mark",
  sourcePath: "designs/mark.design.ts",
  variants: [{ id: "default", source: "export" }],
  canvas: { width: 120, height: 80 },
};

describe("buildDesignRenderRequest", () => {
  it("includes resolvedArgs in parameters", () => {
    const first = buildDesignRenderRequest({
      projectRoot: "/projects/demo",
      design,
      variantId: "default",
      resolvedArgs: { stroke: 2 },
    });
    const second = buildDesignRenderRequest({
      projectRoot: "/projects/demo",
      design,
      variantId: "default",
      resolvedArgs: { stroke: 4 },
    });
    expect(first.parameters.resolvedArgs).toEqual({ stroke: 2 });
    expect(second.parameters.resolvedArgs).toEqual({ stroke: 4 });
    expect(JSON.stringify(first.parameters.resolvedArgs)).not.toBe(
      JSON.stringify(second.parameters.resolvedArgs),
    );
  });
});

describe("pickConstructionArtifactSha256", () => {
  const digest =
    "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

  it("prefers construction outputs on the receipt", () => {
    expect(
      pickConstructionArtifactSha256({
        id: "job-1",
        state: "succeeded",
        receipt: {
          outputs: [
            {
              id: "construction:bbbbbbbb",
              sha256: digest,
              mediaType: "application/json",
            },
          ],
        },
      }),
    ).toBe(digest);
  });

  it("falls back to diagnostics", () => {
    expect(
      pickConstructionArtifactSha256({
        id: "job-2",
        state: "succeeded",
        receipt: {
          diagnostics: [`construction ${digest}`],
          outputs: [],
        },
      }),
    ).toBe(digest);
  });
});