import { ExitCode } from "./exit-codes.ts";

export class CliError extends Error {
  readonly exitCode: ExitCode;
  readonly details: Record<string, unknown> | undefined;
  /** When true, structured JSON was already written to stdout. */
  readonly stdoutEmitted: boolean;

  constructor(
    message: string,
    exitCode: ExitCode,
    details?: Record<string, unknown>,
    options?: { stdoutEmitted?: boolean },
  ) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
    this.details = details;
    this.stdoutEmitted = options?.stdoutEmitted ?? false;
  }
}

export function writeJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

export function writeLine(message: string): void {
  process.stdout.write(`${message}\n`);
}

export function writeDiagnostic(message: string): void {
  process.stderr.write(`${message}\n`);
}

export function emitError(error: unknown, json: boolean): ExitCode {
  if (error instanceof CliError) {
    if (json && !error.stdoutEmitted) {
      writeJson({
        ok: false,
        error: error.message,
        ...(error.details ?? {}),
      });
    }
    writeDiagnostic(error.message);
    return error.exitCode;
  }

  const message = error instanceof Error ? error.message : String(error);
  if (json) {
    writeJson({ ok: false, error: message });
  }
  writeDiagnostic(message);
  return ExitCode.Usage;
}
