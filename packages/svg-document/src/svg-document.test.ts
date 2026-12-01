import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  inspectDocument,
  normalizeSvg,
  normalizeSvgDocument,
  parseSvg,
  sanitizeSvg,
  serializeSvg,
  SvgUnsupportedUnitError,
} from "./index.ts";

const worktreeRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

function loadFixture(relative: string): string {
  return readFileSync(join(worktreeRoot, relative), "utf8");
}

describe("normalize / viewBox", () => {
  it("preserves nonzero viewBox origin", () => {
    const source = loadFixture("fixtures/svg-conformance/nonzero-viewbox.svg");
    const result = normalizeSvgDocument(source);

    expect(result.width).toBe(256);
    expect(result.height).toBe(256);
    expect(result.viewBox).toEqual([-512, -512, 1024, 1024]);
    expect(result.hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("throws SvgUnsupportedUnitError for percentage width", () => {
    const source = loadFixture("fixtures/svg-conformance/percent-width.svg");
    expect(() => normalizeSvg(source)).toThrow(SvgUnsupportedUnitError);
    expect(() => normalizeSvgDocument(source)).toThrow(SvgUnsupportedUnitError);
  });
});

describe("parse / serialize", () => {
  it("adds missing xmlns on serialize", () => {
    const doc = parseSvg(`<svg width="10" height="10"><rect x="0" y="0" width="10" height="10"/></svg>`);
    const out = serializeSvg(doc);
    expect(out).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(out.trimStart().startsWith("<svg")).toBe(true);
  });

  it("round-trips a simple rect and still contains the rect", () => {
    const source = `<svg width="40" height="40" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="4" width="32" height="32" fill="#123456"/></svg>`;
    const doc = parseSvg(source);
    const out = serializeSvg(doc);
    expect(out).toContain("<rect");
    expect(out).toContain('fill="#123456"');
    expect(out).toContain('width="32"');

    const again = serializeSvg(parseSvg(out));
    expect(again).toBe(out);
  });
});

describe("sanitize", () => {
  it("strips script and onclick with error diagnostics", () => {
    const source = loadFixture("fixtures/svg-security/script.svg");
    const result = sanitizeSvg(source, {
      allowScripts: false,
      allowExternalRefs: false,
      maxElements: 1000,
    });

    expect(result.svg.toLowerCase()).not.toContain("<script");
    expect(result.svg.toLowerCase()).not.toContain("onclick");
    expect(result.svg).toContain("<rect");

    const codes = result.diagnostics.map((d) => d.code);
    expect(codes).toContain("svg_script_removed");
    expect(codes).toContain("svg_event_handler_removed");
    expect(
      result.diagnostics.every(
        (d) =>
          d.code !== "svg_script_removed" &&
          d.code !== "svg_event_handler_removed"
            ? true
            : d.severity === "error",
      ),
    ).toBe(true);
  });

  it("strips external image href", () => {
    const source = loadFixture("fixtures/svg-security/external-image.svg");
    const result = sanitizeSvg(source, {
      allowScripts: false,
      allowExternalRefs: false,
      maxElements: 1000,
    });

    expect(result.svg).not.toContain("https://example.com");
    expect(result.svg).toContain("<image");
    expect(
      result.diagnostics.some((d) => d.code === "svg_external_ref_removed"),
    ).toBe(true);
  });
});

describe("inspect / nested", () => {
  it("nested svg does not crash", () => {
    const source = loadFixture("fixtures/svg-conformance/nested.svg");
    const doc = parseSvg(source);
    const inspection = inspectDocument(doc);

    expect(inspection.nestedSvgCount).toBe(1);
    expect(inspection.elementCounts.rect).toBe(2);
    expect(inspection.viewports.length).toBeGreaterThanOrEqual(1);
    expect(() => serializeSvg(doc)).not.toThrow();
    expect(() => normalizeSvgDocument(source)).not.toThrow();
  });
});
