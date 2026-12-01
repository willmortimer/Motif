import path from "node:path";

import { ExitCode } from "../exit-codes.ts";
import type { ProjectMigrateFlags } from "../parse-argv.ts";
import { CliError, writeJson, writeLine } from "../protocol.ts";
import { runPythonModule } from "../python-bin.ts";

/**
 * Spawn `python -m motif_server.persistence migrate`. The API server is not required.
 * Node does not open SQLite.
 */
export async function runProjectMigrate(flags: ProjectMigrateFlags): Promise<void> {
  const projectRoot = path.resolve(flags.root ?? process.cwd());
  const result = await runPythonModule(
    ["motif_server.persistence", "migrate"],
    JSON.stringify({ projectRoot }),
  );
  if (result.kind === "unavailable") {
    throw new CliError(
      result.message ??
        "Python is not available. motif project migrate needs python -m motif_server.persistence.",
      ExitCode.Config,
    );
  }
  const stdout = result.stdout.trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    const detail = result.stderr.trim();
    throw new CliError(
      detail.length > 0 ? detail : "motif project migrate produced no JSON",
      ExitCode.Config,
    );
  }
  if (!isRecord(parsed) || parsed.ok !== true) {
    const message =
      isRecord(parsed) && typeof parsed.error === "string"
        ? parsed.error
        : "motif project migrate failed";
    throw new CliError(message, ExitCode.Config);
  }
  if (result.exitCode !== 0) {
    throw new CliError("motif project migrate failed", ExitCode.Config);
  }
  if (flags.json) {
    writeJson(parsed);
    return;
  }
  const receipt = isRecord(parsed.receipt) ? parsed.receipt : undefined;
  const imported = typeof receipt?.imported === "number" ? receipt.imported : 0;
  writeLine(`Migrated legacy cache (${imported} imported)`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
