import { spawn } from "node:child_process";
import path from "node:path";

import { ExitCode } from "../exit-codes.ts";
import type { ServeFlags } from "../parse-argv.ts";
import { CliError, writeDiagnostic } from "../protocol.ts";
import {
  repoRootFromHere,
  resolvePython,
  SERVICE_HOST,
  SERVICE_PORT,
} from "../python-bin.ts";

export async function runServe(flags: ServeFlags): Promise<number> {
  const host = flags.host ?? SERVICE_HOST;
  if (host !== SERVICE_HOST) {
    throw new CliError(
      `motif serve binds to ${SERVICE_HOST} only. Refusing host "${host}".`,
      ExitCode.Usage,
    );
  }
  const port = flags.port ?? SERVICE_PORT;
  const projectRoot = path.resolve(flags.root ?? process.cwd());
  const repoRoot = repoRootFromHere();
  if (repoRoot === undefined) {
    throw new CliError(
      "Motif Python package was not found. motif serve needs python -m motif_server.api.",
      ExitCode.Config,
    );
  }
  const pythonDir = path.join(repoRoot, "python");
  const interpreter = resolvePython(repoRoot);
  const existingPythonPath = process.env.PYTHONPATH;
  const pythonPath =
    existingPythonPath === undefined || existingPythonPath.length === 0
      ? pythonDir
      : `${pythonDir}${path.delimiter}${existingPythonPath}`;

  writeDiagnostic(`Starting Motif service on http://${host}:${port}`);

  const child = spawn(interpreter, ["-m", "motif_server.api"], {
    cwd: pythonDir,
    env: {
      ...process.env,
      PYTHONPATH: pythonPath,
      PYTHONDONTWRITEBYTECODE: "1",
      MOTIF_HOST: host,
      MOTIF_PORT: String(port),
      MOTIF_PROJECT_ROOT: projectRoot,
    },
    stdio: "inherit",
  });

  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT" || error.code === "EACCES") {
        reject(
          new CliError(
            "Python is not available. motif serve needs python -m motif_server.api.",
            ExitCode.Config,
          ),
        );
        return;
      }
      reject(error);
    });
    child.on("close", (exitCode) => {
      resolve(exitCode);
    });
  });

  if (code === 0 || code === null) {
    return ExitCode.Ok;
  }
  throw new CliError(`motif serve exited with status ${code}`, ExitCode.Config);
}
