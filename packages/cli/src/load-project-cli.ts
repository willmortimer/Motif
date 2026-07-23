import { loadProject, type MotifProject } from "@motif/project";

import { ExitCode } from "./exit-codes.ts";
import { CliError } from "./protocol.ts";

function mapProjectLoadError(error: unknown): CliError {
  if (error instanceof CliError) {
    return error;
  }

  const message = error instanceof Error ? error.message : String(error);

  if (/Motif config|motif\.config/i.test(message)) {
    return new CliError(message, ExitCode.Config);
  }

  if (
    /Design module|Board module|Duplicate (design|board) id/i.test(message) ||
    /designs\/|boards\/|\.design\.|\.board\./i.test(message)
  ) {
    return new CliError(message, ExitCode.DesignDiscovery);
  }

  return new CliError(message, ExitCode.Config);
}

export async function loadProjectCli(root?: string): Promise<MotifProject> {
  try {
    return await loadProject(root);
  } catch (error) {
    throw mapProjectLoadError(error);
  }
}
