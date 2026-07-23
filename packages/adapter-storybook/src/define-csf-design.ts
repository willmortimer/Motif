import { defineDesign, type DesignDefinition } from "@motif/core";

import { STORYBOOK_CSF_ADAPTER_ID } from "./ids.ts";
import { registerStorybookAdapters } from "./register.ts";

export interface DefineStorybookCsfDesignOptions<
  TArgs = Record<string, unknown>,
> {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  canvas: DesignDefinition<TArgs>["canvas"];
  args: DesignDefinition<TArgs>["args"];
  /**
   * CSF-like story render. Receives resolved Motif args.
   * Prefer returning an SVG string or SVG-root VNode for browser-free `motif render`.
   */
  render?: (args: TArgs) => unknown;
  /** Optional CSF `component` alias when `render` is omitted. */
  component?: (args: TArgs) => unknown;
}

/**
 * Build a Motif design that uses the CSF-simple Storybook adapter.
 */
export function defineStorybookCsfDesign<TArgs = Record<string, unknown>>(
  options: DefineStorybookCsfDesignOptions<TArgs>,
): DesignDefinition<TArgs> {
  registerStorybookAdapters();

  const storyRender = options.render ?? options.component;
  if (storyRender === undefined) {
    throw new Error(
      "defineStorybookCsfDesign requires render() or component()",
    );
  }

  return defineDesign<TArgs>({
    id: options.id,
    title: options.title,
    ...(options.description !== undefined
      ? { description: options.description }
      : {}),
    ...(options.tags !== undefined ? { tags: options.tags } : {}),
    adapter: STORYBOOK_CSF_ADAPTER_ID,
    canvas: options.canvas,
    args: options.args,
    render(ctx) {
      // CSF story object — adapter evaluates render(args).
      return {
        args: ctx.args as Record<string, unknown>,
        render: (args: Record<string, unknown>) =>
          storyRender(args as TArgs),
      };
    },
  });
}
