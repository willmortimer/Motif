import { isSvgString, isVNode, serializeVNode, type VNode } from "./vnode.ts";

/**
 * CSF3-like story object: optional args + render (or a bare render function).
 */
export interface CsfStoryObject {
  readonly args?: Record<string, unknown>;
  readonly render: (args: Record<string, unknown>) => unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isCsfStoryObject(value: unknown): value is CsfStoryObject {
  if (!isRecord(value)) {
    return false;
  }
  if (typeof value.render !== "function") {
    return false;
  }
  if (value.args !== undefined && !isRecord(value.args)) {
    return false;
  }
  return true;
}

function looksLikeHtml(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  return (
    trimmed.startsWith("<!doctype") ||
    trimmed.startsWith("<html") ||
    trimmed.startsWith("<body") ||
    trimmed.startsWith("<div") ||
    trimmed.startsWith("<span") ||
    trimmed.startsWith("<section")
  );
}

/**
 * Evaluate a CSF story-shaped value into a concrete render result.
 */
export function evaluateStoryOutput(output: unknown): unknown {
  if (typeof output === "function") {
    return (output as () => unknown)();
  }
  if (isCsfStoryObject(output)) {
    return output.render(output.args ?? {});
  }
  return output;
}

function adaptEvaluated(evaluated: unknown): string {
  if (isSvgString(evaluated)) {
    return evaluated.trim();
  }

  if (isVNode(evaluated)) {
    const svg = serializeVNode(evaluated as VNode).trim();
    if (!svg.startsWith("<svg")) {
      throw new Error(
        'Adapter "storybook-csf" expects an <svg> root VNode (HTML capture deferred)',
      );
    }
    return svg;
  }

  if (typeof evaluated === "string") {
    const trimmed = evaluated.trim();
    if (looksLikeHtml(trimmed)) {
      throw new Error(
        'Adapter "storybook-csf" HTML stories require browser capture; prefer SVG-returning stories in v0',
      );
    }
    throw new Error(
      'Adapter "storybook-csf" expects SVG markup, an SVG VNode, or a CSF story object',
    );
  }

  throw new Error(
    'Adapter "storybook-csf" expects SVG markup, an SVG VNode, a story function, or { render, args }',
  );
}

/**
 * Adapt CSF-simple story output into an SVG document string.
 * Registered on the renderer so jiti-loaded design modules share the same handler.
 */
export function adaptStorybookCsf(output: unknown): string {
  return adaptEvaluated(evaluateStoryOutput(output));
}
