import { renderBoardArtifact } from "./board-render.ts";

export type BoardWorkerSuccess = {
  ok: true;
  svg: string;
  sha256: string;
};

export type BoardWorkerFailure = {
  ok: false;
  code: string;
  error: string;
};

export type BoardWorkerResult = BoardWorkerSuccess | BoardWorkerFailure;

export async function runBoardWorker(): Promise<number> {
  const raw = await readStdin();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    writeResult({
      ok: false,
      code: "invalid_request",
      error: "board worker stdin is not JSON",
    });
    return 1;
  }
  const result = await executeBoardWorker(parsed);
  writeResult(result);
  return result.ok ? 0 : 1;
}

export async function executeBoardWorker(
  input: unknown,
): Promise<BoardWorkerResult> {
  if (!isRecord(input)) {
    return fail("invalid_request", "board worker input must be a JSON object");
  }
  const projectRoot = readString(input, "projectRoot");
  const boardId = readString(input, "boardId");
  if (projectRoot === undefined || boardId === undefined) {
    return fail("invalid_request", "projectRoot and boardId are required");
  }
  const selector = readString(input, "selector");
  try {
    const rendered = await renderBoardArtifact({
      projectRoot,
      boardId,
      ...(selector !== undefined ? { selector } : {}),
    });
    return {
      ok: true,
      svg: rendered.svg,
      sha256: rendered.sha256,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return fail("render_failed", message);
  }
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

function fail(code: string, error: string): BoardWorkerFailure {
  return { ok: false, code, error };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(
  record: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) {
    return false;
  }
  return (
    entry.endsWith("board-worker.ts") ||
    entry.endsWith("board-worker.mjs") ||
    entry.endsWith("board-worker.js")
  );
}

if (isDirectRun()) {
  runBoardWorker().then(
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