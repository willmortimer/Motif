import { describe, expect, it } from "vitest";

import {
  defineDesign,
  expandMatrix,
  formatSelector,
  hashContent,
  parseSelector,
  resolveArgs,
  variantMatrix,
} from "./index.ts";

describe("resolveArgs", () => {
  const design = defineDesign({
    id: "mark",
    title: "Mark",
    adapter: "svg-string",
    canvas: { width: 100, height: 100 },
    args: {
      strokeWidth: { type: "number", default: 48, min: 1 },
      cap: {
        type: "enum",
        default: "round",
        values: ["round", "square"] as const,
      },
      label: { type: "string", default: "Signal" },
      optionalAsset: { type: "asset", accept: [".png"] as const },
    },
    render() {
      return null;
    },
  });

  it("merges design defaults, variant args, then overrides", () => {
    const resolved = resolveArgs(
      design,
      { strokeWidth: 96, label: "Primary" },
      { cap: "square" },
    );

    expect(resolved).toEqual({
      strokeWidth: 96,
      cap: "square",
      label: "Primary",
    });
  });

  it("keeps defaults when variant and overrides are omitted", () => {
    expect(resolveArgs(design)).toEqual({
      strokeWidth: 48,
      cap: "round",
      label: "Signal",
    });
  });

  it("lets overrides win over variant args", () => {
    expect(
      resolveArgs(design, { strokeWidth: 64 }, { strokeWidth: 112 }),
    ).toEqual({
      strokeWidth: 112,
      cap: "round",
      label: "Signal",
    });
  });
});

describe("expandMatrix", () => {
  it("expands the cartesian product and applies filter", () => {
    const matrix = variantMatrix({
      id: "StrokeStudy",
      group: "Stroke study",
      status: "exploratory",
      args: {
        strokeWidth: [48, 64, 80],
        cap: ["round", "square"],
      },
      filter(args) {
        return !(
          typeof args.strokeWidth === "number" &&
          args.strokeWidth < 64 &&
          args.cap === "square"
        );
      },
    });

    const expanded = expandMatrix(matrix);

    expect(expanded).toHaveLength(5);
    expect(expanded.map((entry) => entry.id)).toEqual([
      "StrokeStudy/strokeWidth-48_cap-round",
      "StrokeStudy/strokeWidth-64_cap-round",
      "StrokeStudy/strokeWidth-64_cap-square",
      "StrokeStudy/strokeWidth-80_cap-round",
      "StrokeStudy/strokeWidth-80_cap-square",
    ]);
    expect(expanded[0]).toMatchObject({
      group: "Stroke study",
      status: "exploratory",
      args: { strokeWidth: 48, cap: "round" },
    });
  });

  it("produces a stable empty-args entry when matrix args are empty", () => {
    const expanded = expandMatrix(
      variantMatrix({
        id: "Solo",
        args: {},
      }),
    );

    expect(expanded).toEqual([
      {
        id: "Solo",
        args: {},
      },
    ]);
  });
});

describe("selectors", () => {
  it("round-trips design, tag, and status selectors", () => {
    const cases = [
      "tilde-mark",
      "tilde-mark/Signal",
      "tilde-mark/StrokeStudy/strokeWidth-96_cap-round",
      "tag:featured",
      "status:candidate",
    ] as const;

    for (const selector of cases) {
      const parsed = parseSelector(selector);
      expect(formatSelector(parsed)).toBe(selector);
    }
  });

  it("parses design and nested variant segments", () => {
    expect(parseSelector("tilde-mark")).toEqual({
      kind: "design",
      designId: "tilde-mark",
    });
    expect(parseSelector("tilde-mark/Signal")).toEqual({
      kind: "design",
      designId: "tilde-mark",
      variantId: "Signal",
    });
    expect(
      parseSelector("tilde-mark/StrokeStudy/strokeWidth-96_cap-round"),
    ).toEqual({
      kind: "design",
      designId: "tilde-mark",
      variantId: "StrokeStudy/strokeWidth-96_cap-round",
    });
  });

  it("parses tag and status selectors", () => {
    expect(parseSelector("tag:featured")).toEqual({
      kind: "tag",
      tag: "featured",
    });
    expect(parseSelector("status:exploratory")).toEqual({
      kind: "status",
      status: "exploratory",
    });
  });

  it("rejects empty tag/status and invalid status values", () => {
    expect(() => parseSelector("tag:")).toThrow(/missing tag/);
    expect(() => parseSelector("status:")).toThrow(/missing status/);
    expect(() => parseSelector("status:unknown")).toThrow(/status must be one of/);
  });

  it("keeps design/variant formatSelector overload", () => {
    expect(formatSelector("hello")).toBe("hello");
    expect(formatSelector("hello", "Primary")).toBe("hello/Primary");
  });
});

describe("hashContent", () => {
  it("is stable for the same input and differs across inputs", () => {
    const a = hashContent("motif");
    const b = hashContent("motif");
    const c = hashContent("motif!");
    const bytes = hashContent(new TextEncoder().encode("motif"));

    expect(a).toBe(b);
    expect(a).toBe(bytes);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});
