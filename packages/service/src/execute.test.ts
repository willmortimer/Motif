import { describe, expect, it } from "vitest";

import { executeOperation } from "./execute.ts";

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
