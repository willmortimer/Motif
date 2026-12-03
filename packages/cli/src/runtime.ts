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
  readonly nodeRoot: string;
  readonly worker: string;
  readonly sourceCommit: string;
  readonly componentVersions: Readonly<Record<string, string>>;
}

export type RuntimeSource = "env" | "installed" | "checkout";

export interface ResolvedRuntime {
  readonly root: string;
  readonly source: RuntimeSource;
  readonly pythonDir: string;
  readonly version: string;
  readonly pin: string;
  readonly manifest: RuntimeManifest | undefined;
  /** Set when `MOTIF_RUNTIME` overrode the project pin / installed path. */
  readonly runtimeOverride?: "MOTIF_RUNTIME";
}

export const DEFAULT_RUNTIME_PIN = "0.4.2";
export const RUNTIME_MANIFEST_NAME = "runtime.json";

const PYTHON_MARKER = path.join("python", "motif_server", "__init__.py");
const NATIVE_MARKER = path.join("native", "motif-svg", "Cargo.toml");
const INSTALL_SCRIPT_MARKER = path.join("scripts", "install-motif.sh");

/**
 * A Motif git checkout (not an installed version tree).
 * Installed runtimes also contain `python/motif_server` but lack native/scripts markers.
 */
export function hasCheckoutMarker(root: string): boolean {
  if (!existsSync(path.join(root, PYTHON_MARKER))) {
    return false;
  }
  return (
    existsSync(path.join(root, NATIVE_MARKER)) ||
    existsSync(path.join(root, INSTALL_SCRIPT_MARKER))
  );
}

/**
 * Walk upward for a Motif checkout (`python/motif_server` + native/scripts).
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

/**
 * Walk for a Motif project: `motif.config.ts`, or `motif/motif.config.ts` (capsule host).
 */
export function findProjectRoot(startDir: string): string | undefined {
  let current = path.resolve(startDir);
  for (;;) {
    if (existsSync(path.join(current, "motif.config.ts"))) {
      return current;
    }
    const capsuleConfig = path.join(current, "motif", "motif.config.ts");
    if (existsSync(capsuleConfig)) {
      return path.join(current, "motif");
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return undefined;
    }
    current = parent;
  }
}

/**
 * Read `package.json` `motif.runtime` when present.
 */
export function readProjectRuntimePin(projectRoot: string): string | undefined {
  const packageJsonPath = path.join(projectRoot, "package.json");
  if (!existsSync(packageJsonPath)) {
    return undefined;
  }
  try {
    const raw = JSON.parse(readFileSync(packageJsonPath, "utf8")) as unknown;
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      return undefined;
    }
    const motif = (raw as Record<string, unknown>).motif;
    if (motif === null || typeof motif !== "object" || Array.isArray(motif)) {
      return undefined;
    }
    const runtime = (motif as Record<string, unknown>).runtime;
    if (typeof runtime !== "string" || runtime.trim().length === 0) {
      return undefined;
    }
    return runtime.trim();
  } catch {
    return undefined;
  }
}

/**
 * Pin used for `~/.local/share/motif/versions/<pin>/`.
 * Prefers the project's `motif.runtime`, then `MOTIF_VERSION`, then `0.4.2`.
 */
export function resolveRuntimePin(
  startDir: string = process.cwd(),
): string {
  const projectRoot = findProjectRoot(startDir);
  if (projectRoot !== undefined) {
    const projectPin = readProjectRuntimePin(projectRoot);
    if (projectPin !== undefined) {
      return projectPin;
    }
  }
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
      typeof record.gallery !== "string" ||
      typeof record.nodeRoot !== "string" ||
      typeof record.worker !== "string" ||
      typeof record.sourceCommit !== "string" ||
      record.componentVersions === null ||
      typeof record.componentVersions !== "object" ||
      Array.isArray(record.componentVersions)
    ) {
      return undefined;
    }
    const componentVersions: Record<string, string> = {};
    for (const [key, value] of Object.entries(
      record.componentVersions as Record<string, unknown>,
    )) {
      if (typeof value !== "string") {
        return undefined;
      }
      componentVersions[key] = value;
    }
    return {
      schemaVersion: 1,
      version: record.version,
      python: record.python,
      motifSvg: record.motifSvg,
      gallery: record.gallery,
      nodeRoot: record.nodeRoot,
      worker: record.worker,
      sourceCommit: record.sourceCommit,
      componentVersions,
    };
  } catch {
    return undefined;
  }
}

/** True when a complete 0.4.2-shaped manifest is present under the runtime root. */
export function hasCompleteRuntimeManifest(runtimeRoot: string): boolean {
  return readRuntimeManifest(runtimeRoot) !== undefined;
}

export function isGlobalLauncher(): boolean {
  if (process.env.MOTIF_LAUNCHER === "global") {
    return true;
  }
  const argv1 = process.argv[1];
  if (argv1 === undefined || argv1.length === 0) {
    return false;
  }
  const resolved = path.resolve(argv1);
  const globalBin = path.join(homedir(), ".local", "bin", "motif");
  return resolved === globalBin;
}

/**
 * Absolute path for a manifest entry (python / motifSvg / worker / gallery / nodeRoot).
 */
export function resolveManifestPath(
  runtimeRoot: string,
  relativeOrAbsolute: string,
): string {
  if (path.isAbsolute(relativeOrAbsolute)) {
    return relativeOrAbsolute;
  }
  return path.join(runtimeRoot, relativeOrAbsolute);
}

function resolvedFromRoot(
  root: string,
  source: RuntimeSource,
  pin: string,
  manifest: RuntimeManifest | undefined,
  runtimeOverride?: "MOTIF_RUNTIME",
): ResolvedRuntime {
  return {
    root,
    source,
    pythonDir: path.join(root, "python"),
    version: manifest?.version ?? pin,
    pin,
    manifest,
    ...(runtimeOverride !== undefined ? { runtimeOverride } : {}),
  };
}

export interface ResolveMotifRuntimeOptions {
  /** Directory used to walk for project pin / capsule (default: startDir). */
  readonly startDir?: string;
  /**
   * CLI module directory for checkout-fallback detection
   * (default: this module's directory).
   */
  readonly cliModuleDir?: string;
}

/**
 * Resolution order:
 * 1. `MOTIF_RUNTIME` path override when the user exported it (doctor reports
 *    `runtimeOverride: MOTIF_RUNTIME`). The global launcher must not set this —
 *    pin selection by `~/.local/bin/motif` is not an override.
 * 2. `~/.local/share/motif/versions/<pin>/` for the project pin
 *    (`motif.config.ts` / capsule `package.json` `motif.runtime`, else
 *    `MOTIF_VERSION`, else `0.4.2`) when `runtime.json` is a complete manifest
 * 3. Checkout fallback only when this CLI lives inside a Motif git checkout
 *    and the process is not the global launcher (`MOTIF_LAUNCHER=global` or
 *    argv under `~/.local/bin/motif`). No checkout fallback when the pin is
 *    missing under the global launcher.
 */
export function resolveMotifRuntime(
  startDir: string = process.cwd(),
  options: ResolveMotifRuntimeOptions = {},
): ResolvedRuntime | undefined {
  const walkDir = options.startDir ?? startDir;
  const pin = resolveRuntimePin(walkDir);

  const envRuntime = process.env.MOTIF_RUNTIME;
  if (envRuntime !== undefined && envRuntime.trim().length > 0) {
    const root = path.resolve(envRuntime.trim());
    const manifest = readRuntimeManifest(root);
    return resolvedFromRoot(root, "env", pin, manifest, "MOTIF_RUNTIME");
  }

  const installedRoot = installedRuntimeRoot(pin);
  const installedManifest = readRuntimeManifest(installedRoot);
  if (installedManifest !== undefined) {
    return resolvedFromRoot(installedRoot, "installed", pin, installedManifest);
  }

  if (isGlobalLauncher()) {
    return undefined;
  }

  const cliModuleDir =
    options.cliModuleDir ?? path.dirname(fileURLToPath(import.meta.url));
  const checkoutFromCli = findCheckoutRoot(cliModuleDir);
  if (checkoutFromCli !== undefined) {
    const manifest = readRuntimeManifest(checkoutFromCli);
    return resolvedFromRoot(checkoutFromCli, "checkout", pin, manifest);
  }

  return undefined;
}
