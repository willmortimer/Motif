import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { validateSvg } from "./validate.ts";

const badFixture = readFileSync(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../fixtures/bad-external-ref.svg",
  ),
  "utf8",
);

describe("validateSvg", () => {
  const goodSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="#ff0000" />
</svg>`;

  it("passes a basic production SVG", () => {
    const result = validateSvg(goodSvg);
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it("flags external HTTP references", () => {
    const result = validateSvg(badFixture);
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([
      expect.objectContaining({
        code: "EXTERNAL_REFERENCE",
        severity: "warning",
      }),
      expect.objectContaining({
        code: "EMBEDDED_RASTER",
        severity: "warning",
      }),
    ]);
  });

  it("treats external references as errors under strict policy", () => {
    const result = validateSvg(badFixture, { strictExternalRefs: true });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code === "EXTERNAL_REFERENCE")).toBe(
      true,
    );
  });

  it("fails when dimensions are missing", () => {
    const result = validateSvg('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "MISSING_DIMENSIONS" }),
        expect.objectContaining({ code: "EMPTY_SVG" }),
      ]),
    );
  });

  it("fails when width or height are zero", () => {
    const result = validateSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="100" viewBox="0 0 0 100"><rect width="1" height="1"/></svg>',
    );
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "INVALID_DIMENSIONS" }),
      ]),
    );
  });
});
