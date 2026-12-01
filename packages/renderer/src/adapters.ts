import { readFileSync } from "node:fs";

import type { AdapterReference } from "@motif/core";

import { adaptStorybookCsf } from "./adapt-storybook-csf.ts";
import { isSvgString, isVNode, serializeVNode } from "./vnode.ts";

/** Built-in SVG adapters shipped with `@motif/renderer`. */
export type BuiltinSvgAdapterId = "raw-svg" | "svg-string" | "svg-jsx" | "mjs";

/** Optional vector adapters provided by `@motif/adapter-*` packages. */
export type OptionalSvgAdapterId =
  | "paper"
  | "svgjs"
  | "satori"
  | "three-svg"
  | "storybook-csf"
  | "react"
  | "vue"
  | "svelte"
  | "solid";

/** Raster / generative adapters (routing only in core; engines are optional). */
export type RasterAdapterId = "canvas-2d" | "p5" | "three-webgl";

export type GenerativeAdapterId =
  | "canvas-2d"
  | "p5"
  | "three-svg"
  | "three-webgl";

/**
 * Adapter id resolved at render time.
 * Built-ins plus known optional ids and any ids registered via {@link registerAdapter}.
 */
export type SvgAdapterId =
  | BuiltinSvgAdapterId
  | OptionalSvgAdapterId
  | (string & {});

export type AdapterId = SvgAdapterId | RasterAdapterId | GenerativeAdapterId;

export type AdapterOutputKind = "vector" | "raster";

/** Convert a design/board `render()` result into an SVG document string. */
export type AdaptRenderOutput = (output: unknown) => string;

interface AdapterRegistration {
  readonly outputKind: AdapterOutputKind;
  readonly isSvg: boolean;
  readonly adapt?: AdaptRenderOutput;
}

const BUILTIN_ADAPTER_IDS: readonly BuiltinSvgAdapterId[] = [
  "raw-svg",
  "svg-string",
  "svg-jsx",
  "mjs",
];

const adapterRegistry = new Map<string, AdapterRegistration>();

function requireSvgString(output: unknown, adapterId: string): string {
  if (typeof output !== "string") {
    throw new Error(`Adapter "${adapterId}" expects render() to return an SVG string`);
  }
  const trimmed = output.trim();
  if (!trimmed.startsWith("<svg")) {
    throw new Error(`Adapter "${adapterId}" expects SVG output starting with <svg`);
  }
  return trimmed;
}

/**
 * Raw SVG adapter: accept an SVG document string, or a filesystem path to an .svg file
 * (used by discovered raw `.svg` designs that return their absolute path from render()).
 */
function adaptRawSvg(output: unknown): string {
  if (typeof output !== "string") {
    throw new Error('Adapter "raw-svg" expects render() to return an SVG string or file path');
  }
  const trimmed = output.trim();
  if (trimmed.startsWith("<svg")) {
    return trimmed;
  }

  try {
    const fromDisk = readFileSync(trimmed, "utf8").trim();
    if (!fromDisk.startsWith("<svg")) {
      throw new Error(
        `File "${trimmed}" does not contain an SVG document starting with <svg`,
      );
    }
    return fromDisk;
  } catch (error) {
    if (error instanceof Error && error.message.includes("does not contain")) {
      throw error;
    }
    throw new Error(
      'Adapter "raw-svg" expects SVG markup or a readable .svg file path',
    );
  }
}

function adaptSvgString(output: unknown): string {
  return requireSvgString(output, "svg-string");
}

function adaptMjs(output: unknown): string {
  return requireSvgString(output, "mjs");
}

function adaptSvgJsx(output: unknown): string {
  if (isSvgString(output)) {
    return output.trim();
  }
  if (isVNode(output)) {
    const svg = serializeVNode(output).trim();
    if (!svg.startsWith("<svg")) {
      throw new Error('Adapter "svg-jsx" expects an <svg> root element');
    }
    return svg;
  }
  throw new Error(
    'Adapter "svg-jsx" expects render() to return an SVG string or VNode',
  );
}

function svgStringAdapter(adapterId: string): AdaptRenderOutput {
  return (output) => requireSvgString(output, adapterId);
}

function defineAdapter(
  id: string,
  registration: AdapterRegistration,
): void {
  adapterRegistry.set(id, registration);
}

function registerBuiltinAdapters(): void {
  defineAdapter("raw-svg", {
    outputKind: "vector",
    isSvg: true,
    adapt: adaptRawSvg,
  });
  defineAdapter("svg-string", {
    outputKind: "vector",
    isSvg: true,
    adapt: adaptSvgString,
  });
  defineAdapter("svg-jsx", {
    outputKind: "vector",
    isSvg: true,
    adapt: adaptSvgJsx,
  });
  defineAdapter("mjs", {
    outputKind: "vector",
    isSvg: true,
    adapt: adaptMjs,
  });

  // Raster routing. The node-canvas engine lives in @motif/adapter-canvas.
  defineAdapter("canvas-2d", {
    outputKind: "raster",
    isSvg: false,
  });

  // Optional packages: ids are known so resolveAdapterId works before import.
  defineAdapter("p5", {
    outputKind: "raster",
    isSvg: false,
  });
  defineAdapter("three-svg", {
    outputKind: "vector",
    isSvg: true,
    adapt: svgStringAdapter("three-svg"),
  });
  defineAdapter("three-webgl", {
    outputKind: "raster",
    isSvg: false,
  });

  // Vector authoring adapters (@motif/adapter-paper|svgjs|satori).
  // Designs return SVG strings; packages supply Paper / SVG.js / Satori helpers.
  for (const id of ["paper", "svgjs", "satori"] as const) {
    defineAdapter(id, {
      outputKind: "vector",
      isSvg: true,
      adapt: svgStringAdapter(id),
    });
  }

  // Framework SSR bridges — packages serialize components to SVG strings.
  for (const id of ["react", "vue", "svelte", "solid"] as const) {
    defineAdapter(id, {
      outputKind: "vector",
      isSvg: true,
      adapt: svgStringAdapter(id),
    });
  }

  // CSF-simple Storybook bridge (@motif/adapter-storybook authoring helpers).
  defineAdapter("storybook-csf", {
    outputKind: "vector",
    isSvg: true,
    adapt: adaptStorybookCsf,
  });

  // Package-name aliases (e.g. design.adapter = "adapter-paper").
  for (const [alias, canonical] of [
    ["adapter-paper", "paper"],
    ["adapter-svgjs", "svgjs"],
    ["adapter-satori", "satori"],
    ["adapter-storybook", "storybook-csf"],
    ["adapter-react", "react"],
    ["adapter-vue", "vue"],
    ["adapter-svelte", "svelte"],
    ["adapter-solid", "solid"],
  ] as const) {
    const entry = adapterRegistry.get(canonical);
    if (entry) {
      defineAdapter(alias, entry);
    }
  }
}

registerBuiltinAdapters();

export interface RegisterAdapterOptions {
  readonly outputKind?: AdapterOutputKind;
  readonly isSvg?: boolean;
}

/**
 * Register an optional adapter additively.
 * Built-in ids cannot be replaced.
 */
export function registerAdapter(
  id: string,
  adapt: AdaptRenderOutput,
  options: RegisterAdapterOptions = {},
): void {
  if ((BUILTIN_ADAPTER_IDS as readonly string[]).includes(id)) {
    throw new Error(`Cannot replace built-in adapter "${id}"`);
  }
  const outputKind = options.outputKind ?? "vector";
  const isSvg = options.isSvg ?? outputKind === "vector";
  adapterRegistry.set(id, { outputKind, isSvg, adapt });
}

/** Whether an adapter id is currently registered (built-in or optional). */
export function hasAdapter(id: string): boolean {
  return adapterRegistry.has(id);
}

/** Snapshot of registered adapter ids (built-ins first, then optional, unique). */
export function listRegisteredAdapters(): readonly string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const id of BUILTIN_ADAPTER_IDS) {
    seen.add(id);
    ids.push(id);
  }
  for (const id of [...adapterRegistry.keys()].sort()) {
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function resolveAdapterId(adapter: AdapterReference): AdapterId {
  const id = typeof adapter === "string" ? adapter : adapter.id;
  if (!adapterRegistry.has(id)) {
    throw new Error(`Unsupported SVG adapter: ${id}`);
  }
  // Normalize package-name aliases to canonical short ids.
  switch (id) {
    case "adapter-paper":
      return "paper";
    case "adapter-svgjs":
      return "svgjs";
    case "adapter-satori":
      return "satori";
    case "adapter-storybook":
      return "storybook-csf";
    case "adapter-react":
      return "react";
    case "adapter-vue":
      return "vue";
    case "adapter-svelte":
      return "svelte";
    case "adapter-solid":
      return "solid";
    default:
      return id;
  }
}

export function resolveAdapterOutputKind(
  adapterId: AdapterId | string,
): AdapterOutputKind {
  const entry = adapterRegistry.get(adapterId);
  if (entry === undefined) {
    throw new Error(`Unsupported SVG adapter: ${adapterId}`);
  }
  return entry.outputKind;
}

export function isSvgAdapterId(
  adapterId: AdapterId | string,
): adapterId is SvgAdapterId {
  const entry = adapterRegistry.get(adapterId);
  return entry?.isSvg === true;
}

/**
 * Convert a design render result into an SVG document string.
 */
export function adaptRenderOutput(
  output: unknown,
  adapterId: SvgAdapterId,
): string {
  const entry = adapterRegistry.get(adapterId);
  if (entry === undefined || entry.adapt === undefined) {
    throw new Error(`Unsupported SVG adapter: ${adapterId}`);
  }
  return entry.adapt(output);
}
