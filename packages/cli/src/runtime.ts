import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Inline copy of RuntimeManifest from @motif/contracts (schemaVersion 1).
 * Worktree contracts may lag the primary freeze; keep this shape stable.
 */
export interface RuntimeManifest {
  readonly schemaVersion: 1;
  readonly version: string;
  readonly python: string;
  readonly motifSvg: string;
  readonly gallery: string;
}

export type RuntimeSource = "env" | "installed" | "checkout";

export interface ResolvedRuntime {
  readonly root: string;
  readonly source: RuntimeSource;
  readonly pythonDir: string;
  readonly version: string;
  readonly manifest: RuntimeManifest | undefined;
}

export const DEFAULT_RUNTIME_PIN = "0.4.1";
export const RUNTIME_MANIFEST_NAME = "runtime.json";

const CHECKOUT_MARKER = path.join("python", "motif_server", "__init__.py");

/**
 * Pin used for `~/.local/share/motif/versions/<pin>/`.
 * `MOTIF_VERSION` overrides the default `0.4.1`.
 */
export function resolveRuntimePin(): string {
  const configured = process.env.MOTIF_VERSION;
  if (configured !== undefined && configured.trim().length > 0) {
    return configured.trim();
  }
  return DEFAULT_RUNTIME_PIN;
}

export function installedRuntimeRoot(pin: string = resolveRuntimePin()): string {
  return path.join(homedir(), ".local", "share", "motif", "versions", pin);
}

export function runtimeManifestPath(runtimeRoot: string): string {
  return path.join(runtimeRoot, RUNTIME_MANIFEST_NAME);
}

export function hasCheckoutMarker(root: string): boolean {
  return existsSync(path.join(root, CHECKOUT_MARKER));
}

/**
 * Walk upward for a Motif checkout (`python/motif_server/__init__.py`).
 * Unchanged developer fallback used by `findRepoRoot`.
 */
export function findCheckoutRoot(startDir: string): string | undefined {
  let current = path.resolve(startDir);
  for (;;) {
    if (hasCheckoutMarker(current)) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return undefined;
    }
    current = parent;
  }
}

export function readRuntimeManifest(runtimeRoot: string): RuntimeManifest | undefined {
  const manifestFile = runtimeManifestPath(runtimeRoot);
  if (!existsSync(manifestFile)) {
    return undefined;
  }
  try {
    const raw = JSON.parse(readFileSync(manifestFile, "utf8")) as unknown;
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      return undefined;
    }
    const record = raw as Record<string, unknown>;
    if (
      record.schemaVersion !== 1 ||
      typeof record.version !== "string" ||
      typeof record.python !== "string" ||
      typeof record.motifSvg !== "string" ||
      typeof record.gallery !== "string"
    ) {
      return undefined;
    }
    return {
      schemaVersion: 1,
      version: record.version,
      python: record.python,
      motifSvg: record.motifSvg,
      gallery: record.gallery,
    };
  } catch {
    return undefined;
  }
}

function resolvedFromRoot(
  root: string,
  source: RuntimeSource,
  manifest: RuntimeManifest | undefined,
): ResolvedRuntime {
  return {
    root,
    source,
    pythonDir: path.join(root, "python"),
    version: manifest?.version ?? resolveRuntimePin(),
    manifest,
  };
}

/**
 * Resolution order:
 * 1. `MOTIF_RUNTIME` when set
 * 2. `~/.local/share/motif/versions/<pin>/` when `runtime.json` exists
 * 3. Motif checkout walk from `startDir` (developers)
 */
export function resolveMotifRuntime(
  startDir: string = path.dirname(fileURLToPath(import.meta.url)),
): ResolvedRuntime | undefined {
  const envRuntime = process.env.MOTIF_RUNTIME;
  if (envRuntime !== undefined && envRuntime.trim().length > 0) {
    const root = path.resolve(envRuntime.trim());
    const manifest = readRuntimeManifest(root);
    return resolvedFromRoot(root, "env", manifest);
  }

  const installedRoot = installedRuntimeRoot();
  const installedManifest = readRuntimeManifest(installedRoot);
  if (installedManifest !== undefined) {
    return resolvedFromRoot(installedRoot, "installed", installedManifest);
  }

  const checkout = findCheckoutRoot(startDir);
  if (checkout !== undefined) {
    const manifest = readRuntimeManifest(checkout);
    return resolvedFromRoot(checkout, "checkout", manifest);
  }

  return undefined;
}
