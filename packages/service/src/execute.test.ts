import { describe, expect, it } from "vitest";

import { executeOperation, revisionHashForRender } from "./execute.ts";

describe("revisionHashForRender", () => {
  const shared = {
    projectId: "demo",
    designId: "mark",
    variantId: "default",
    sourceDigest: "0000000000000000000000000000000000000000000000000000000000000000",
    renderProfileId: "gallery-svg",
  };

  it("differs when resolvedArgs differ", () => {
    const first = revisionHashForRender({
      ...shared,
      resolvedArgs: { stroke: 2 },
    });
    const second = revisionHashForRender({
      ...shared,
      resolvedArgs: { stroke: 3 },
    });
    expect(first).not.toBe(second);
  });
});

describe("executeOperation", () => {
  it("fails unimplemented operations without listening", async () => {
    for (const operation of [
      "reference.segment",
      "reference.trace",
      "study.generate",
      "geometry.fit",
      "identity.export",
    ]) {
      const result = await executeOperation({ operation });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("not_implemented");
        expect(result.error).toContain(operation);
      }
    }
  });
});
