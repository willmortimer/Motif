import { defineDesign, type DesignDefinition } from "@motif/core";

import { STORYBOOK_CSF_ADAPTER_ID } from "./ids.ts";
import { registerStorybookAdapters } from "./register.ts";

export interface PortableStoryMeta<TArgs = Record<string, unknown>> {
  title?: string;
  component?: (args: TArgs) => unknown;
  args?: Partial<TArgs>;
  parameters?: Record<string, unknown>;
}

export interface PortableStoryObject<TArgs = Record<string, unknown>> {
  name?: string;
  args?: Partial<TArgs>;
  render?: (args: TArgs) => unknown;
  play?: (...args: unknown[]) => unknown;
}

export interface ComposePortableStoryOptions<TArgs = Record<string, unknown>> {
  /** Motif design id (defaults from story name / meta title). */
  id: string;
  title?: string;
  description?: string;
  tags?: string[];
  canvas: DesignDefinition<TArgs>["canvas"];
  /** Serializable Motif args schema (defaults derived from merged story args). */
  args?: DesignDefinition<TArgs>["args"];
  meta: PortableStoryMeta<TArgs>;
  story: PortableStoryObject<TArgs>;
}

function asArgsSchema<TArgs>(
  merged: Record<string, unknown>,
): DesignDefinition<TArgs>["args"] {
  const schema: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(merged)) {
    if (typeof value === "number") {
      schema[key] = { type: "number", default: value };
    } else if (typeof value === "boolean") {
      schema[key] = { type: "boolean", default: value };
    } else if (typeof value === "string") {
      schema[key] =
        value.startsWith("#") && (value.length === 4 || value.length === 7)
          ? { type: "color", default: value }
          : { type: "string", default: value };
    } else {
      schema[key] = { type: "string", default: String(value) };
    }
  }
  return schema as DesignDefinition<TArgs>["args"];
}

/**
 * Compose a Storybook-like meta+story pair into a Motif design (Portable Stories style).
 * Prefer stories that return SVG strings for browser-free `motif render`.
 */
export function composePortableStory<TArgs = Record<string, unknown>>(
  options: ComposePortableStoryOptions<TArgs>,
): DesignDefinition<TArgs> {
  registerStorybookAdapters();

  const renderFn =
    options.story.render ??
    options.meta.component ??
    undefined;
  if (renderFn === undefined) {
    throw new Error(
      "composePortableStory requires story.render or meta.component",
    );
  }

  const mergedDefaults = {
    ...(options.meta.args ?? {}),
    ...(options.story.args ?? {}),
  } as Record<string, unknown>;

  const argsSchema =
    options.args ?? asArgsSchema<TArgs>(mergedDefaults);

  const title =
    options.title ??
    options.story.name ??
    options.meta.title ??
    options.id;

  return defineDesign<TArgs>({
    id: options.id,
    title,
    ...(options.description !== undefined
      ? { description: options.description }
      : {}),
    ...(options.tags !== undefined ? { tags: options.tags } : {}),
    adapter: STORYBOOK_CSF_ADAPTER_ID,
    canvas: options.canvas,
    args: argsSchema,
    render(ctx) {
      return {
        args: ctx.args as Record<string, unknown>,
        render: (args: Record<string, unknown>) =>
          renderFn({
            ...mergedDefaults,
            ...args,
          } as TArgs),
      };
    },
  });
}
