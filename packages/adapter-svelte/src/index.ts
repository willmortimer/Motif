import { defineDesign, type DesignDefinition } from "@motif/core";
import { hasAdapter } from "@motif/renderer";
import { render } from "svelte/server";

export const SVELTE_ADAPTER_ID = "svelte" as const;

export function ensureSvgDocument(markup: string, label = "svelte"): string {
  const trimmed = markup.trim();
  // svelte/server wraps in comments / body; extract svg if needed.
  const svgStart = trimmed.indexOf("<svg");
  if (svgStart === -1) {
    throw new Error(
      `Adapter "${label}" expected an <svg> root from SSR (got: ${trimmed.slice(0, 48)}…)`,
    );
  }
  const svg = trimmed.slice(svgStart);
  const svgEnd = svg.lastIndexOf("</svg>");
  const document =
    svgEnd === -1 ? svg : svg.slice(0, svgEnd + "</svg>".length);
  if (!document.includes("xmlns=")) {
    return document.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return document;
}

export interface SvelteRenderComponent {
  // Svelte 5 compiled component shape used by svelte/server render().
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (internals: any, props: Record<string, unknown>): any;
}

/**
 * Render a compiled Svelte component to an SVG document string.
 */
export function renderSvelteToSvg(
  component: SvelteRenderComponent,
  props: Record<string, unknown> = {},
): string {
  const result = render(component, { props });
  return ensureSvgDocument(result.body);
}

export interface DefineSvelteDesignOptions<TArgs = Record<string, unknown>> {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  canvas: DesignDefinition<TArgs>["canvas"];
  args: DesignDefinition<TArgs>["args"];
  /** Prefer returning an SVG string (Motif render is sync). */
  component: (args: TArgs) => string;
}

export function defineSvelteDesign<TArgs = Record<string, unknown>>(
  options: DefineSvelteDesignOptions<TArgs>,
): DesignDefinition<TArgs> {
  if (!hasAdapter(SVELTE_ADAPTER_ID)) {
    throw new Error(`Expected adapter "${SVELTE_ADAPTER_ID}" to be registered`);
  }

  return defineDesign<TArgs>({
    id: options.id,
    title: options.title,
    ...(options.description !== undefined
      ? { description: options.description }
      : {}),
    ...(options.tags !== undefined ? { tags: options.tags } : {}),
    adapter: SVELTE_ADAPTER_ID,
    canvas: options.canvas,
    args: options.args,
    render(ctx) {
      return ensureSvgDocument(options.component(ctx.args));
    },
  });
}
