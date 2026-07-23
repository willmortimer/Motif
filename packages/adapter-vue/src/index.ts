import {
  createApp,
  defineComponent,
  h,
  type Component,
} from "vue";
import { renderToString } from "vue/server-renderer";

import { defineDesign, type DesignDefinition } from "@motif/core";
import { hasAdapter } from "@motif/renderer";

export const VUE_ADAPTER_ID = "vue" as const;

export function ensureSvgDocument(markup: string, label = "vue"): string {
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
 * Render a Vue component (or VNode factory) to an SVG document string.
 */
export async function renderVueToSvg(
  component: Component,
  props: Record<string, unknown> = {},
): Promise<string> {
  const app = createApp(component, props);
  const html = await renderToString(app);
  return ensureSvgDocument(html);
}

export interface DefineVueDesignOptions<TArgs = Record<string, unknown>> {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  canvas: DesignDefinition<TArgs>["canvas"];
  args: DesignDefinition<TArgs>["args"];
  /** Sync SVG string, or async Vue SSR helper. Prefer returning SVG string from design.render. */
  component: (args: TArgs) => string | Promise<string>;
}

/**
 * Vue Motif design. Prefer `component` returning an SVG string (or await renderVueToSvg).
 */
export function defineVueDesign<TArgs = Record<string, unknown>>(
  options: DefineVueDesignOptions<TArgs>,
): DesignDefinition<TArgs> {
  if (!hasAdapter(VUE_ADAPTER_ID)) {
    throw new Error(`Expected adapter "${VUE_ADAPTER_ID}" to be registered`);
  }

  return defineDesign<TArgs>({
    id: options.id,
    title: options.title,
    ...(options.description !== undefined
      ? { description: options.description }
      : {}),
    ...(options.tags !== undefined ? { tags: options.tags } : {}),
    adapter: VUE_ADAPTER_ID,
    canvas: options.canvas,
    args: options.args,
    render(ctx) {
      const out = options.component(ctx.args);
      if (typeof out !== "string") {
        throw new Error(
          'defineVueDesign component must return an SVG string synchronously (await renderVueToSvg at module scope or inside an async factory used before render)',
        );
      }
      return ensureSvgDocument(out);
    },
  });
}

export { defineComponent, h, renderToString };
