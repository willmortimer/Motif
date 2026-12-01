import { executeOperation } from "./execute.ts";

export { executeOperation, type WorkerFailure, type WorkerResult, type WorkerSuccess } from "./execute.ts";

export async function runWorker(): Promise<number> {
  const raw = await readStdin();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    writeResult({ ok: false, code: "invalid_request", error: "worker stdin is not JSON" });
    return 1;
  }
  const result = await executeOperation(parsed);
  if (result.ok) {
    // Staged bytes, not a receipt. Python publishes after sha256 matches.
    writeResult(result);
    return 0;
  }
  writeResult({ ok: false, code: result.code, error: result.error });
  return 1;
}

function writeResult(value: unknown): void {
  process.stdout.write(JSON.stringify(value));
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) {
    return false;
  }
  return (
    entry.endsWith("worker.ts") ||
    entry.endsWith("worker.mjs") ||
    entry.endsWith("worker.js")
  );
}

if (isDirectRun()) {
  runWorker().then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      writeResult({ ok: false, code: "render_failed", error: message });
      process.exitCode = 1;
    },
  );
}
