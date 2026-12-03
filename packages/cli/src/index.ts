import { ExitCode } from "./exit-codes.ts";
import { parseArgv } from "./parse-argv.ts";
import { emitError } from "./protocol.ts";

export { ExitCode } from "./exit-codes.ts";
export { parseArgv } from "./parse-argv.ts";
export type { BaselineResult } from "./commands/baseline.ts";
export type { BoardResult } from "./commands/board.ts";
export type { CaptureResult } from "./commands/capture.ts";
export type { CiBundleResult } from "./commands/ci.ts";
export type { CleanResult } from "./commands/clean.ts";
export type { DiffResult } from "./commands/diff.ts";
export type { DoctorResult } from "./commands/doctor.ts";
export type { ExportResult } from "./commands/export.ts";
export type { GraphResult } from "./commands/graph.ts";
export type { InitResult } from "./commands/init.ts";
export type { InspectResult } from "./commands/inspect.ts";
export type { ListResult } from "./commands/list.ts";
export type { MatrixResult } from "./commands/matrix.ts";
export type { RenderResult } from "./commands/render.ts";
export type { ValidateResult } from "./commands/validate.ts";

/**
 * Run the Motif CLI with argv excluding node and script path.
 * Returns the process exit code.
 */
export async function runCli(argv: string[]): Promise<number> {
  let json = argv.includes("--json");

  try {
    const parsed = parseArgv(argv);
    json = parsed.flags.json;

    switch (parsed.command) {
      case "init": {
        const { runInit } = await import("./commands/init.ts");
        await runInit(parsed.flags);
        return ExitCode.Ok;
      }
      case "list": {
        const { runList } = await import("./commands/list.ts");
        await runList(parsed.flags);
        return ExitCode.Ok;
      }
      case "inspect": {
        const { runInspect } = await import("./commands/inspect.ts");
        await runInspect(parsed.flags);
        return ExitCode.Ok;
      }
      case "render": {
        const { runRender } = await import("./commands/render.ts");
        await runRender(parsed.flags);
        return ExitCode.Ok;
      }
      case "dev": {
        const { runDev } = await import("./commands/dev.ts");
        await runDev(parsed.flags);
        return ExitCode.Ok;
      }
      case "board": {
        const { runBoard } = await import("./commands/board.ts");
        await runBoard(parsed.flags);
        return ExitCode.Ok;
      }
      case "capture": {
        const { runCapture } = await import("./commands/capture.ts");
        await runCapture(parsed.flags);
        return ExitCode.Ok;
      }
      case "validate": {
        const { runValidate } = await import("./commands/validate.ts");
        await runValidate(parsed.flags);
        return ExitCode.Ok;
      }
      case "export": {
        const { runExport } = await import("./commands/export.ts");
        await runExport(parsed.flags);
        return ExitCode.Ok;
      }
      case "matrix": {
        const { runMatrix } = await import("./commands/matrix.ts");
        await runMatrix(parsed.flags);
        return ExitCode.Ok;
      }
      case "diff": {
        const { runDiff } = await import("./commands/diff.ts");
        await runDiff(parsed.flags);
        return ExitCode.Ok;
      }
      case "doctor": {
        const { runDoctor } = await import("./commands/doctor.ts");
        await runDoctor(parsed.flags);
        return ExitCode.Ok;
      }
      case "clean": {
        const { runClean } = await import("./commands/clean.ts");
        await runClean(parsed.flags);
        return ExitCode.Ok;
      }
      case "graph": {
        const { runGraph } = await import("./commands/graph.ts");
        await runGraph(parsed.flags);
        return ExitCode.Ok;
      }
      case "baseline": {
        const { runBaseline } = await import("./commands/baseline.ts");
        await runBaseline(parsed.flags);
        return ExitCode.Ok;
      }
      case "ci": {
        const { runCi } = await import("./commands/ci.ts");
        const result = await runCi(parsed.flags);
        return result.ok ? ExitCode.Ok : ExitCode.Validation;
      }
      case "mcp": {
        const { runMcp } = await import("./commands/mcp.ts");
        await runMcp(parsed.flags);
        return ExitCode.Ok;
      }
      case "serve": {
        const { runServe } = await import("./commands/serve.ts");
        return await runServe(parsed.flags);
      }
      case "job": {
        const { runJobList } = await import("./commands/job.ts");
        await runJobList(parsed.flags);
        return ExitCode.Ok;
      }
      case "project": {
        const { runProjectMigrate } = await import("./commands/project.ts");
        await runProjectMigrate(parsed.flags);
        return ExitCode.Ok;
      }
      case "discover": {
        const { runDiscover } = await import("./commands/discover.ts");
        await runDiscover(parsed.flags);
        return ExitCode.Ok;
      }
      case "palette": {
        const { runPalette } = await import("./commands/discover.ts");
        await runPalette(parsed.flags);
        return ExitCode.Ok;
      }
      default: {
        const exhaustive: never = parsed;
        return exhaustive;
      }
    }
  } catch (error) {
    return emitError(error, json);
  }
}
