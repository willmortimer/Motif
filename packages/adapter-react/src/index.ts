import { defineDesign, type DesignDefinition } from "@motif/core";
import { hasAdapter } from "@motif/renderer";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

export const REACT_ADAPTER_ID = "react" as const;

export function ensureSvgDocument(markup: string, label = "react"): string {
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
 * Render a React element tree to an SVG document string.
 */
export function renderReactToSvg(element: ReactElement): string {
  return ensureSvgDocument(renderToStaticMarkup(element));
}

export interface DefineReactDesignOptions<TArgs = Record<string, unknown>> {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  canvas: DesignDefinition<TArgs>["canvas"];
  args: DesignDefinition<TArgs>["args"];
  /** Return an SVG-root React element or an SVG string. */
  component: (args: TArgs) => ReactNode;
}

export function defineReactDesign<TArgs = Record<string, unknown>>(
  options: DefineReactDesignOptions<TArgs>,
): DesignDefinition<TArgs> {
  if (!hasAdapter(REACT_ADAPTER_ID)) {
    throw new Error(`Expected adapter "${REACT_ADAPTER_ID}" to be registered`);
  }

  return defineDesign<TArgs>({
    id: options.id,
    title: options.title,
    ...(options.description !== undefined
      ? { description: options.description }
      : {}),
    ...(options.tags !== undefined ? { tags: options.tags } : {}),
    adapter: REACT_ADAPTER_ID,
    canvas: options.canvas,
    args: options.args,
    render(ctx) {
      const node = options.component(ctx.args);
      if (typeof node === "string") {
        return ensureSvgDocument(node);
      }
      if (
        node === null ||
        node === undefined ||
        typeof node === "boolean" ||
        typeof node === "number"
      ) {
        throw new Error("React Motif component must return an SVG element or string");
      }
      return renderReactToSvg(node as ReactElement);
    },
  });
}

export { createElement };
