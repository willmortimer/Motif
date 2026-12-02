import { runBaseline } from "./commands/baseline.ts";
import { runBoard } from "./commands/board.ts";
import { runCapture } from "./commands/capture.ts";
import { runCi } from "./commands/ci.ts";
import { runClean } from "./commands/clean.ts";
import { runDev } from "./commands/dev.ts";
import { runDiff } from "./commands/diff.ts";
import { runDiscover, runPalette } from "./commands/discover.ts";
import { runDoctor } from "./commands/doctor.ts";
import { runExport } from "./commands/export.ts";
import { runGraph } from "./commands/graph.ts";
import { runInit } from "./commands/init.ts";
import { runInspect } from "./commands/inspect.ts";
import { runList } from "./commands/list.ts";
import { runMatrix } from "./commands/matrix.ts";
import { runJobList } from "./commands/job.ts";
import { runMcp } from "./commands/mcp.ts";
import { runProjectMigrate } from "./commands/project.ts";
import { runRender } from "./commands/render.ts";
import { runServe } from "./commands/serve.ts";
import { runValidate } from "./commands/validate.ts";
import { ExitCode } from "./exit-codes.ts";
import { parseArgv } from "./parse-argv.ts";
import { emitError } from "./protocol.ts";

export { ExitCode } from "./exit-codes.ts";
export { parseArgv } from "./parse-argv.ts";
export { runBaseline } from "./commands/baseline.ts";
export { runBoard } from "./commands/board.ts";
export { runCapture } from "./commands/capture.ts";
export { runCi } from "./commands/ci.ts";
export { runClean } from "./commands/clean.ts";
export { runDev } from "./commands/dev.ts";
export { runDiff } from "./commands/diff.ts";
export { runDiscover, runPalette } from "./commands/discover.ts";
export { runDoctor } from "./commands/doctor.ts";
export { runExport } from "./commands/export.ts";
export { runGraph } from "./commands/graph.ts";
export { runInit } from "./commands/init.ts";
export { runInspect } from "./commands/inspect.ts";
export { runList } from "./commands/list.ts";
export { runMatrix } from "./commands/matrix.ts";
export { runJobList } from "./commands/job.ts";
export { runMcp } from "./commands/mcp.ts";
export { runProjectMigrate } from "./commands/project.ts";
export { runRender } from "./commands/render.ts";
export { runServe } from "./commands/serve.ts";
export { runValidate } from "./commands/validate.ts";
export {
  createMotifMcpServer,
  startMotifMcpServer,
} from "./mcp-server.ts";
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
      case "init":
        await runInit(parsed.flags);
        return ExitCode.Ok;
      case "list":
        await runList(parsed.flags);
        return ExitCode.Ok;
      case "inspect":
        await runInspect(parsed.flags);
        return ExitCode.Ok;
      case "render":
        await runRender(parsed.flags);
        return ExitCode.Ok;
      case "dev":
        await runDev(parsed.flags);
        return ExitCode.Ok;
      case "board":
        await runBoard(parsed.flags);
        return ExitCode.Ok;
      case "capture":
        await runCapture(parsed.flags);
        return ExitCode.Ok;
      case "validate":
        await runValidate(parsed.flags);
        return ExitCode.Ok;
      case "export":
        await runExport(parsed.flags);
        return ExitCode.Ok;
      case "matrix":
        await runMatrix(parsed.flags);
        return ExitCode.Ok;
      case "diff":
        await runDiff(parsed.flags);
        return ExitCode.Ok;
      case "doctor":
        await runDoctor(parsed.flags);
        return ExitCode.Ok;
      case "clean":
        await runClean(parsed.flags);
        return ExitCode.Ok;
      case "graph":
        await runGraph(parsed.flags);
        return ExitCode.Ok;
      case "baseline":
        await runBaseline(parsed.flags);
        return ExitCode.Ok;
      case "ci": {
        const result = await runCi(parsed.flags);
        return result.ok ? ExitCode.Ok : ExitCode.Validation;
      }
      case "mcp":
        await runMcp(parsed.flags);
        return ExitCode.Ok;
      case "serve":
        return await runServe(parsed.flags);
      case "job":
        await runJobList(parsed.flags);
        return ExitCode.Ok;
      case "project":
        await runProjectMigrate(parsed.flags);
        return ExitCode.Ok;
      case "discover":
        await runDiscover(parsed.flags);
        return ExitCode.Ok;
      case "palette":
        await runPalette(parsed.flags);
        return ExitCode.Ok;
      default: {
        const exhaustive: never = parsed;
        return exhaustive;
      }
    }
  } catch (error) {
    return emitError(error, json);
  }
}
