/**
 * @motif/adapter-satori — Satori JSX/object-tree → SVG helpers.
 *
 * Adapter id: `"satori"` (alias: `"adapter-satori"`).
 * `renderToSvg` is async; designs may top-level-await a static SVG, or return
 * an SVG string produced earlier. Motif's sync `render()` expects an SVG string.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import satori, { type SatoriOptions } from "satori";

const FIXTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), "../fixtures");

/** JSX-like object tree accepted by Satori (avoids a React runtime dependency). */
export type SatoriElement = {
  type: string;
  props: {
    style?: Record<string, string | number>;
    children?: string | SatoriElement | Array<string | SatoriElement>;
    [key: string]: unknown;
  };
};

export interface RenderToSvgOptions {
  width: number;
  height: number;
  fonts?: SatoriOptions["fonts"];
  embedFont?: boolean;
}

let defaultFontData: Buffer | undefined;

/**
 * Load the bundled Inter Regular fixture (deterministic, no network).
 */
export function loadDefaultFont(): Buffer {
  if (defaultFontData === undefined) {
    defaultFontData = readFileSync(join(FIXTURES_DIR, "Inter-Regular.ttf"));
  }
  return defaultFontData;
}

/**
 * Render a Satori element tree (JSX-like object) to an SVG string.
 */
export async function renderToSvg(
  element: SatoriElement,
  options: RenderToSvgOptions,
): Promise<string> {
  const fonts =
    options.fonts ??
    ([
      {
        name: "Inter",
        data: loadDefaultFont(),
        weight: 400,
        style: "normal" as const,
      },
    ] satisfies SatoriOptions["fonts"]);

  // Satori's public type is ReactNode; object trees are supported at runtime.
  const svg = await satori(element as never, {
    width: options.width,
    height: options.height,
    fonts,
    ...(options.embedFont !== undefined
      ? { embedFont: options.embedFont }
      : {}),
  });

  const trimmed = svg.trim();
  if (!trimmed.startsWith("<svg")) {
    throw new Error("Satori did not produce an <svg> document");
  }
  return trimmed;
}

/**
 * Convenience: a simple centered-label card used by fixtures/tests.
 */
export async function renderSatoriCard(options: {
  width: number;
  height: number;
  label: string;
  background?: string;
  color?: string;
}): Promise<string> {
  const background = options.background ?? "#111827";
  const color = options.color ?? "#f9fafb";

  return renderToSvg(
    {
      type: "div",
      props: {
        style: {
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: background,
          color,
          fontSize: Math.max(16, Math.floor(options.height / 3)),
          fontFamily: "Inter",
        },
        children: options.label,
      },
    },
    { width: options.width, height: options.height },
  );
}

export { satori };
