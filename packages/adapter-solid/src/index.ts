import { defineDesign, type DesignDefinition } from "@motif/core";
import { hasAdapter } from "@motif/renderer";
import { renderToString } from "solid-js/web";
import type { JSX } from "solid-js";

export const SOLID_ADAPTER_ID = "solid" as const;

export function ensureSvgDocument(markup: string, label = "solid"): string {
  const trimmed = markup.trim();
  if (!trimmed.startsWith("<svg")) {
    throw new Error(
      `Adapter "${label}" expected an <svg> root from SSR (got: ${trimmed.slice(0, 48)}…)`,
    );
  }
  if (!trimmed.includes("xmlns=")) {
    return trimmed.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return trimmed;
}

/**
 * Render a Solid JSX tree to an SVG document string.
 */
export function renderSolidToSvg(tree: () => JSX.Element): string {
  return ensureSvgDocument(renderToString(tree));
}

export interface DefineSolidDesignOptions<TArgs = Record<string, unknown>> {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  canvas: DesignDefinition<TArgs>["canvas"];
  args: DesignDefinition<TArgs>["args"];
  /** Prefer SVG string for sync Motif render; or use renderSolidToSvg at call site. */
  component: (args: TArgs) => string;
}

export function defineSolidDesign<TArgs = Record<string, unknown>>(
  options: DefineSolidDesignOptions<TArgs>,
): DesignDefinition<TArgs> {
  if (!hasAdapter(SOLID_ADAPTER_ID)) {
    throw new Error(`Expected adapter "${SOLID_ADAPTER_ID}" to be registered`);
  }

  return defineDesign<TArgs>({
    id: options.id,
    title: options.title,
    ...(options.description !== undefined
      ? { description: options.description }
      : {}),
    ...(options.tags !== undefined ? { tags: options.tags } : {}),
    adapter: SOLID_ADAPTER_ID,
    canvas: options.canvas,
    args: options.args,
    render(ctx) {
      return ensureSvgDocument(options.component(ctx.args));
    },
  });
}
