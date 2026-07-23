import { defineVariant } from "@motif/core";
import { hasAdapter, renderDesign } from "@motif/renderer";
import { describe, expect, it } from "vitest";

import {
  adaptStorybookCsf,
  composePortableStory,
  defineStorybookCsfDesign,
  evaluateStoryOutput,
  STORYBOOK_CSF_ADAPTER_ID,
} from "./index.ts";

describe("@motif/adapter-storybook", () => {
  it("registers storybook-csf on import", () => {
    expect(hasAdapter(STORYBOOK_CSF_ADAPTER_ID)).toBe(true);
  });

  it("evaluates CSF story objects to SVG strings", () => {
    const svg = adaptStorybookCsf({
      args: { fill: "#3366ff" },
      render: (args: Record<string, unknown>) =>
        `<svg width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="${String(args.fill)}"/></svg>`,
    });

    expect(svg).toContain("<svg");
    expect(svg).toContain('fill="#3366ff"');
  });

  it("evaluates bare story functions", () => {
    const evaluated = evaluateStoryOutput(() => '<svg width="1" height="1"></svg>');
    expect(evaluated).toContain("<svg");
  });

  it("renders a CSF design fixture to normalized SVG", () => {
    const design = defineStorybookCsfDesign<{ fill: string }>({
      id: "story-fixture",
      title: "Story Fixture",
      canvas: { width: 64, height: 64 },
      args: {
        fill: { type: "color", default: "#112233" },
      },
      render(args) {
        return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" fill="${args.fill}"/></svg>`;
      },
    });

    const primary = defineVariant({
      id: "Primary",
      args: { fill: "#ff5500" },
    });

    const result = renderDesign({
      design,
      ...(primary.args !== undefined ? { variantArgs: primary.args } : {}),
    });

    expect(result.svg).toBeDefined();
    expect(result.svg).toContain("<svg");
    expect(result.svg).toContain('fill="#ff5500"');
    expect(result.artifact.kind).toBe("vector");
    expect(result.artifact.hash.length).toBeGreaterThan(0);
  });

  it("composes a Portable Stories meta+story into a Motif design", () => {
    const design = composePortableStory<{ fill: string }>({
      id: "portable-mark",
      canvas: { width: 48, height: 48 },
      meta: {
        title: "Mark/Portable",
        args: { fill: "#00aa88" },
        component: (args) =>
          `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="${args.fill}"/></svg>`,
      },
      story: {
        name: "Default",
        args: { fill: "#2244ff" },
      },
    });

    const result = renderDesign({ design });
    expect(result.svg).toContain('fill="#2244ff"');
  });
});
