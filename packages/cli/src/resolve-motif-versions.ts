import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

function readPackageJson(packageJsonPath: string): string | undefined {
  try {
    const pkg = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
      version?: string;
    };
    return typeof pkg.version === "string" ? pkg.version : undefined;
  } catch {
    return undefined;
  }
}

function readPackageVersion(packageName: string): string | undefined {
  try {
    return readPackageJson(require.resolve(`${packageName}/package.json`));
  } catch {
    return undefined;
  }
}

const RENDER_CACHE_PACKAGE_NAMES = [
  "@motif/core",
  "@motif/renderer",
  "@motif/cache",
  "@motif/cli",
] as const;

function readCliPackageVersion(): string | undefined {
  const cliPackageJson = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../package.json",
  );
  return readPackageJson(cliPackageJson);
}

/**
 * Resolve installed Motif package versions from the CLI's dependency graph.
 */
export function resolveMotifPackageVersions(): Record<string, string> {
  const versions: Record<string, string> = {};

  const cliVersion = readCliPackageVersion();
  if (cliVersion !== undefined) {
    versions["@motif/cli"] = cliVersion;
  }

  const motifVersion = readPackageVersion("motif");
  if (motifVersion !== undefined) {
    versions.motif = motifVersion;
  }

  return versions;
}

/**
 * Stable package-version string for render cache keys.
 * Example: `@motif/core@0.0.0;@motif/renderer@0.0.0;@motif/cache@0.0.0;@motif/cli@0.0.0`
 */
export function formatRenderCachePackageVersions(): string {
  const parts: string[] = [];
  for (const name of RENDER_CACHE_PACKAGE_NAMES) {
    const version =
      name === "@motif/cli"
        ? readCliPackageVersion()
        : readPackageVersion(name);
    if (version !== undefined) {
      parts.push(`${name}@${version}`);
    }
  }
  return parts.join(";");
}
