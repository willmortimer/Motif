import { describe, expect, it } from "vitest";

import {
  constructionSha256FromDiagnostics,
  toGalleryConstructionGraph,
} from "./construction-graph.ts";

const DIGEST =
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

describe("constructionSha256FromDiagnostics", () => {
  it("reads construction digest lines", () => {
    expect(
      constructionSha256FromDiagnostics([
        "artifact svg 10 10 .motif/objects/sha256/aa/bb",
        `construction ${DIGEST}`,
      ]),
    ).toBe(DIGEST);
  });

  it("ignores malformed construction lines", () => {
    expect(
      constructionSha256FromDiagnostics(["construction not-a-digest"]),
    ).toBeUndefined();
  });
});

describe("toGalleryConstructionGraph", () => {
  it("maps geometry-style nodes to gallery nodes", () => {
    const graph = toGalleryConstructionGraph({
      schemaVersion: 1,
      nodes: [
        {
          id: "ring",
          kind: "boolean",
          children: [],
          parameters: { stroke: 2, visible: true },
        },
        { id: "seal", label: "Seal body", bounds: { x: 0, y: 0, width: 10, height: 10 } },
      ],
      relationships: ["ring->seal"],
    });
    expect(graph?.nodes).toEqual([
      { id: "ring", label: "boolean", parameters: { stroke: 2 } },
      {
        id: "seal",
        label: "Seal body",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
      },
    ]);
    expect(graph?.relationships).toEqual(["ring->seal"]);
  });
});