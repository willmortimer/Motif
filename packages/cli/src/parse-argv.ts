import { ExitCode } from "./exit-codes.ts";
import { CliError } from "./protocol.ts";

export type CliCommandName =
  | "init"
  | "list"
  | "inspect"
  | "render"
  | "dev"
  | "board"
  | "capture"
  | "validate"
  | "export"
  | "matrix"
  | "diff"
  | "doctor"
  | "clean"
  | "graph"
  | "baseline"
  | "ci"
  | "mcp"
  | "serve"
  | "job"
  | "project"
  | "discover"
  | "palette";

export interface GlobalFlags {
  json: boolean;
  root: string | undefined;
}

export interface InitFlags extends GlobalFlags {
  capsule: boolean;
}

export interface ListFlags extends GlobalFlags {
  tag: string | undefined;
  status: string | undefined;
}

export interface InspectFlags extends GlobalFlags {
  selector: string;
  schema: boolean;
}

export type RenderFormat = "svg" | "png" | "webp" | "jpeg" | "avif";

export interface RenderFlags extends GlobalFlags {
  selector: string;
  formats: RenderFormat[];
  out: string | undefined;
  optimize: boolean;
  /** Post design.render to the loopback service. Default render stays in-process. */
  service?: boolean;
  servicePort?: number;
}

export interface ServeFlags extends GlobalFlags {
  host: string | undefined;
  port: number | undefined;
}

export interface JobListFlags extends GlobalFlags {
  port: number | undefined;
}

export type ProjectMigrateFlags = GlobalFlags;

export type DiscoverAction = "inventory" | "assets" | "tokens";

export interface DiscoverFlags extends GlobalFlags {
  action: DiscoverAction;
  dryRun: boolean;
}

export type PaletteAction = "extract" | "inspect";

export interface PaletteFlags extends GlobalFlags {
  action: PaletteAction;
  image: string | undefined;
}

export interface DevFlags extends GlobalFlags {
  host: string | undefined;
  port: number | undefined;
}

export interface BoardFlags extends GlobalFlags {
  boardId: string;
  design: string | undefined;
  designs: string[] | undefined;
  formats: RenderFormat[];
  out: string | undefined;
}

export interface CaptureFlags extends GlobalFlags {
  /** Design/variant selector for Motif gallery capture. */
  selector: string | undefined;
  /** Capture an existing Storybook (or other) URL instead of the Motif gallery. */
  url: string | undefined;
}

export interface ValidateFlags extends GlobalFlags {
  selector: string;
}

export interface ExportFlags extends GlobalFlags {
  recipe: string;
  selector: string | undefined;
  design: string | undefined;
  variant: string | undefined;
}

export interface DoctorFlags extends GlobalFlags {
  /** Rewrite capsule `node_modules/@motif/*` symlinks to the selected runtime. */
  repairLinks: boolean;
}

export interface CleanFlags extends GlobalFlags {
  output: boolean;
  screenshots: boolean;
}

export interface MatrixFlags extends GlobalFlags {
  designId: string;
  args: string[];
  formats: RenderFormat[];
}

export type DiffMode = "pixel" | "alpha" | "bounds";

export interface DiffFlags extends GlobalFlags {
  left: string;
  right: string | undefined;
  mode: DiffMode;
  againstBaseline: boolean;
}

export interface BaselineFlags extends GlobalFlags {
  action: "update" | "status";
}

export type CiFlags = GlobalFlags;

export type GraphFlags = GlobalFlags;

export type McpFlags = GlobalFlags;

export type ParsedCli =
  | { command: "init"; flags: InitFlags }
  | { command: "list"; flags: ListFlags }
  | { command: "inspect"; flags: InspectFlags }
  | { command: "render"; flags: RenderFlags }
  | { command: "dev"; flags: DevFlags }
  | { command: "board"; flags: BoardFlags }
  | { command: "capture"; flags: CaptureFlags }
  | { command: "validate"; flags: ValidateFlags }
  | { command: "export"; flags: ExportFlags }
  | { command: "matrix"; flags: MatrixFlags }
  | { command: "diff"; flags: DiffFlags }
  | { command: "doctor"; flags: DoctorFlags }
  | { command: "clean"; flags: CleanFlags }
  | { command: "graph"; flags: GraphFlags }
  | { command: "baseline"; flags: BaselineFlags }
  | { command: "ci"; flags: CiFlags }
  | { command: "mcp"; flags: McpFlags }
  | { command: "serve"; flags: ServeFlags }
  | { command: "job"; flags: JobListFlags }
  | { command: "project"; flags: ProjectMigrateFlags }
  | { command: "discover"; flags: DiscoverFlags }
  | { command: "palette"; flags: PaletteFlags };

const SUPPORTED_RENDER_FORMATS = new Set<RenderFormat>([
  "svg",
  "png",
  "webp",
  "jpeg",
  "avif",
]);
const SUPPORTED_DIFF_MODES = new Set<DiffMode>(["pixel", "alpha", "bounds"]);

const USAGE =
  "Usage: motif <init|list|inspect|render|dev|board|capture|validate|export|matrix|diff|doctor|clean|graph|baseline|ci|mcp|serve|job|project|discover|palette> [options]";

const HELP_TEXT = `${USAGE}

Commands:
  init                 Scaffold motif.config.ts, designs/, AGENTS.md
  list                 List designs, variants, and boards [--tag|--status]
  inspect <selector>   Show design metadata (--schema for args)
  render <selector>    Render SVG/PNG/WebP/JPEG/AVIF to .motif/output
                       --service posts design.render to the loopback API
  dev                  Start the local Preact gallery
  board <id>           brand-theme | contact-sheet | identity-comparison | safe-area | app-mockup | project boards
  capture <selector>   Screenshot Motif /render (or --url for Storybook/external)
  validate <selector>  Render then check vector safety policies
  export <recipe>      Recipes: mark | app-icon | favicon | ios-app-icon | android-icon | macos-icon | social-card
  matrix <design>      Expand variantMatrix / --arg and render combinations
  diff <left> <right>  Compare two selectors (--mode bounds|pixel|alpha)
  diff <left> --against-baseline  Compare selector to .motif/baseline
  doctor               Report environment, project, Chrome, and adapter health
                       [--repair-links] rewrite capsule @motif symlinks to the selected runtime
  clean                Remove .motif/cache and .motif/tmp [--output] [--screenshots]
  graph                Emit machine-readable board dependency graph
  baseline update|status  Update or inspect .motif/baseline snapshots
  ci                   Write CI/PR artifact bundle under .motif/ci/
  mcp                  Start Motif MCP stdio server
  serve                Start the loopback API on 127.0.0.1:4781
  job list             List jobs from the loopback API
  project migrate      Import the legacy cache without starting the API
  discover [--dry-run] Read-only asset/token inventory (never adopts a palette)
  discover assets      List SVG/PNG/JPEG/WebP paths
  discover tokens      List source colors from CSS / JSON / colorsets
  palette extract <image>  Dominant opaque colors from a PNG (observed)
  palette inspect      Inspect discovered source colors without adopting

Global flags: --json  --root <path>`;

function parseRenderFormats(value: string): RenderFormat[] {
  const requested = value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (requested.length === 0) {
    throw new CliError(
      "At least one format is required (svg, png, webp, jpeg, avif).",
      ExitCode.Usage,
    );
  }

  const formats: RenderFormat[] = [];
  for (const format of requested) {
    if (!SUPPORTED_RENDER_FORMATS.has(format as RenderFormat)) {
      throw new CliError(
        `Unsupported format "${format}". Expected comma-separated svg, png, webp, jpeg, and/or avif.`,
        ExitCode.Usage,
      );
    }
    const typed = format as RenderFormat;
    if (!formats.includes(typed)) {
      formats.push(typed);
    }
  }

  return formats;
}

function parseDesignList(value: string): string[] {
  const designs = value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (designs.length === 0) {
    throw new CliError(
      "At least one design is required for --designs",
      ExitCode.Usage,
    );
  }
  return designs;
}

function parseDiffMode(value: string): DiffMode {
  if (!SUPPORTED_DIFF_MODES.has(value as DiffMode)) {
    throw new CliError(
      `Unsupported diff mode "${value}". Expected pixel, alpha, or bounds.`,
      ExitCode.Usage,
    );
  }
  return value as DiffMode;
}

function takeValue(
  argv: string[],
  index: number,
  flag: string,
): { value: string; nextIndex: number } {
  const next = argv[index + 1];
  if (next === undefined || next.startsWith("-")) {
    throw new CliError(`Missing value for ${flag}`, ExitCode.Usage);
  }
  return { value: next, nextIndex: index + 1 };
}

/**
 * Parse Motif CLI argv (without node/bin path).
 */
export function parseArgv(argv: string[]): ParsedCli {
  if (
    argv.length === 0 ||
    argv[0] === "--help" ||
    argv[0] === "-h" ||
    argv[0] === "help"
  ) {
    throw new CliError(HELP_TEXT, ExitCode.Usage);
  }

  const [command, ...rest] = argv;
  if (
    command !== "init" &&
    command !== "list" &&
    command !== "inspect" &&
    command !== "render" &&
    command !== "dev" &&
    command !== "board" &&
    command !== "capture" &&
    command !== "validate" &&
    command !== "export" &&
    command !== "matrix" &&
    command !== "diff" &&
    command !== "doctor" &&
    command !== "clean" &&
    command !== "graph" &&
    command !== "baseline" &&
    command !== "ci" &&
    command !== "mcp" &&
    command !== "serve" &&
    command !== "job" &&
    command !== "project" &&
    command !== "discover" &&
    command !== "palette"
  ) {
    throw new CliError(
      `Unknown command "${command}". Expected init, list, inspect, render, dev, board, capture, validate, export, matrix, diff, doctor, clean, graph, baseline, ci, mcp, serve, job, project, discover, or palette.`,
      ExitCode.Usage,
    );
  }

  let json = false;
  let root: string | undefined;
  let output = false;
  let screenshots = false;
  let capsule = false;
  let schema = false;
  let dryRun = false;
  let formats: RenderFormat[] = ["svg"];
  let out: string | undefined;
  let optimize = false;
  let service = false;
  let host: string | undefined;
  let port: number | undefined;
  let design: string | undefined;
  let designs: string[] | undefined;
  let variant: string | undefined;
  let selector: string | undefined;
  let tag: string | undefined;
  let status: string | undefined;
  let mode: DiffMode = "pixel";
  let url: string | undefined;
  let againstBaseline = false;
  let repairLinks = false;
  const matrixArgs: string[] = [];
  const positionals: string[] = [];

  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (token === undefined) {
      continue;
    }

    switch (token) {
      case "--json":
        json = true;
        break;
      case "--capsule":
        capsule = true;
        break;
      case "--schema":
        schema = true;
        break;
      case "--repair-links":
        if (command !== "doctor") {
          throw new CliError(
            "--repair-links is only valid with doctor",
            ExitCode.Usage,
          );
        }
        repairLinks = true;
        break;
      case "--dry-run":
        if (command !== "discover") {
          throw new CliError(
            "--dry-run is only valid with discover",
            ExitCode.Usage,
          );
        }
        dryRun = true;
        break;
      case "--optimize":
        if (command !== "render") {
          throw new CliError(
            "--optimize is only valid with render",
            ExitCode.Usage,
          );
        }
        optimize = true;
        break;
      case "--service":
        if (command !== "render") {
          throw new CliError(
            "--service is only valid with render",
            ExitCode.Usage,
          );
        }
        service = true;
        break;
      case "--url": {
        if (command !== "capture") {
          throw new CliError(
            "--url is only valid with capture",
            ExitCode.Usage,
          );
        }
        const taken = takeValue(rest, i, "--url");
        url = taken.value;
        i = taken.nextIndex;
        break;
      }
      case "--against-baseline":
        if (command !== "diff") {
          throw new CliError(
            "--against-baseline is only valid with diff",
            ExitCode.Usage,
          );
        }
        againstBaseline = true;
        break;
      case "--root": {
        const taken = takeValue(rest, i, "--root");
        root = taken.value;
        i = taken.nextIndex;
        break;
      }
      case "--out": {
        const taken = takeValue(rest, i, "--out");
        out = taken.value;
        i = taken.nextIndex;
        break;
      }
      case "--format": {
        const taken = takeValue(rest, i, "--format");
        formats = parseRenderFormats(taken.value);
        i = taken.nextIndex;
        break;
      }
      case "--host": {
        const taken = takeValue(rest, i, "--host");
        host = taken.value;
        i = taken.nextIndex;
        break;
      }
      case "--port": {
        const taken = takeValue(rest, i, "--port");
        const parsedPort = Number(taken.value);
        if (!Number.isInteger(parsedPort) || parsedPort <= 0) {
          throw new CliError(
            `Invalid port "${taken.value}". Expected a positive integer.`,
            ExitCode.Usage,
          );
        }
        port = parsedPort;
        i = taken.nextIndex;
        break;
      }
      case "--design": {
        const taken = takeValue(rest, i, "--design");
        design = taken.value;
        i = taken.nextIndex;
        break;
      }
      case "--designs": {
        const taken = takeValue(rest, i, "--designs");
        designs = parseDesignList(taken.value);
        i = taken.nextIndex;
        break;
      }
      case "--variant": {
        const taken = takeValue(rest, i, "--variant");
        variant = taken.value;
        i = taken.nextIndex;
        break;
      }
      case "--selector": {
        const taken = takeValue(rest, i, "--selector");
        selector = taken.value;
        i = taken.nextIndex;
        break;
      }
      case "--tag": {
        const taken = takeValue(rest, i, "--tag");
        tag = taken.value;
        i = taken.nextIndex;
        break;
      }
      case "--status": {
        const taken = takeValue(rest, i, "--status");
        status = taken.value;
        i = taken.nextIndex;
        break;
      }
      case "--arg": {
        const taken = takeValue(rest, i, "--arg");
        matrixArgs.push(taken.value);
        i = taken.nextIndex;
        break;
      }
      case "--mode": {
        const taken = takeValue(rest, i, "--mode");
        mode = parseDiffMode(taken.value);
        i = taken.nextIndex;
        break;
      }
      case "--output":
        output = true;
        break;
      case "--screenshots":
        screenshots = true;
        break;
      case "--help":
      case "-h":
        throw new CliError(USAGE, ExitCode.Usage);
      default:
        if (token.startsWith("-")) {
          throw new CliError(`Unknown option "${token}"`, ExitCode.Usage);
        }
        positionals.push(token);
        break;
    }
  }

  const globals: GlobalFlags = { json, root };

  if (capsule && command !== "init") {
    throw new CliError(
      `--capsule is only valid with motif init`,
      ExitCode.Usage,
    );
  }

  if ((output || screenshots) && command !== "clean") {
    throw new CliError(
      `--output and --screenshots are only valid with motif clean`,
      ExitCode.Usage,
    );
  }

  if (matrixArgs.length > 0 && command !== "matrix") {
    throw new CliError(`--arg is only valid with motif matrix`, ExitCode.Usage);
  }

  // --mode defaults to pixel; only reject when explicitly set on other commands
  // via detecting it was parsed — we track with a sentinel by checking argv.
  const modeExplicit = rest.includes("--mode");
  if (modeExplicit && command !== "diff") {
    throw new CliError(`--mode is only valid with motif diff`, ExitCode.Usage);
  }

  switch (command) {
    case "init":
      if (positionals.length > 0) {
        throw new CliError(
          `Unexpected argument "${positionals[0]}". Usage: motif init [--capsule] [--root dir] [--json]`,
          ExitCode.Usage,
        );
      }
      if (
        schema ||
        out !== undefined ||
        design !== undefined ||
        designs ||
        host !== undefined ||
        port !== undefined ||
        variant !== undefined ||
        selector !== undefined ||
        tag !== undefined ||
        status !== undefined
      ) {
        throw new CliError(
          "init does not accept --schema, --out, --design, --designs, --host, --port, --variant, --selector, --tag, or --status",
          ExitCode.Usage,
        );
      }
      return {
        command: "init",
        flags: { ...globals, capsule },
      };
    case "list":
      if (positionals.length > 0) {
        throw new CliError(
          `Unexpected argument "${positionals[0]}". list takes no positional arguments.`,
          ExitCode.Usage,
        );
      }
      if (schema || out !== undefined || design !== undefined || designs) {
        throw new CliError(
          "list does not accept --schema, --out, --design, or --designs",
          ExitCode.Usage,
        );
      }
      return {
        command: "list",
        flags: { ...globals, tag, status },
      };
    case "inspect": {
      const selector = positionals[0];
      if (selector === undefined) {
        throw new CliError(
          "Usage: motif inspect <design|design/variant|tag:…|status:…> [--schema] [--json]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 1) {
        throw new CliError(
          `Unexpected argument "${positionals[1]}"`,
          ExitCode.Usage,
        );
      }
      if (out !== undefined || design !== undefined || designs) {
        throw new CliError(
          "inspect does not accept --out, --design, or --designs",
          ExitCode.Usage,
        );
      }
      if (tag !== undefined || status !== undefined) {
        throw new CliError(
          "inspect does not accept --tag or --status; use tag:… or status:… selectors",
          ExitCode.Usage,
        );
      }
      return {
        command: "inspect",
        flags: { ...globals, selector, schema },
      };
    }
    case "render": {
      const selector = positionals[0];
      if (selector === undefined) {
        throw new CliError(
          "Usage: motif render <design/variant|tag:…|status:…> [--format svg,png,webp,jpeg,avif] [--optimize] [--out dir] [--service] [--json]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 1) {
        throw new CliError(
          `Unexpected argument "${positionals[1]}"`,
          ExitCode.Usage,
        );
      }
      if (schema) {
        throw new CliError("render does not accept --schema", ExitCode.Usage);
      }
      if (host !== undefined) {
        throw new CliError("render does not accept --host", ExitCode.Usage);
      }
      if (port !== undefined && !service) {
        throw new CliError(
          "render does not accept --port without --service",
          ExitCode.Usage,
        );
      }
      if (design !== undefined || designs) {
        throw new CliError(
          "render does not accept --design or --designs",
          ExitCode.Usage,
        );
      }
      if (tag !== undefined || status !== undefined) {
        throw new CliError(
          "render does not accept --tag or --status; use tag:… or status:… selectors",
          ExitCode.Usage,
        );
      }
      return {
        command: "render",
        flags: {
          ...globals,
          selector,
          formats,
          out,
          optimize,
          service,
          ...(port !== undefined ? { servicePort: port } : {}),
        },
      };
    }
    case "dev": {
      if (positionals.length > 0) {
        throw new CliError(
          `Unexpected argument "${positionals[0]}". dev takes no positional arguments.`,
          ExitCode.Usage,
        );
      }
      if (schema || out !== undefined || design !== undefined || designs) {
        throw new CliError(
          "dev does not accept --schema, --out, --design, or --designs",
          ExitCode.Usage,
        );
      }
      return {
        command: "dev",
        flags: { ...globals, host, port },
      };
    }
    case "board": {
      const boardId = positionals[0];
      if (boardId === undefined) {
        throw new CliError(
          "Usage: motif board <board-id> [--design id] [--designs a,b] [--format svg,png] [--json]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 1) {
        throw new CliError(
          `Unexpected argument "${positionals[1]}"`,
          ExitCode.Usage,
        );
      }
      if (schema) {
        throw new CliError("board does not accept --schema", ExitCode.Usage);
      }
      if (host !== undefined || port !== undefined) {
        throw new CliError(
          "board does not accept --host or --port",
          ExitCode.Usage,
        );
      }
      return {
        command: "board",
        flags: {
          ...globals,
          boardId,
          design,
          designs,
          formats,
          out,
        },
      };
    }
    case "capture": {
      const captureSelector = positionals[0];
      if (captureSelector === undefined && url === undefined) {
        throw new CliError(
          "Usage: motif capture <design/variant> | motif capture --url <storybook-or-page-url> [--json]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 1) {
        throw new CliError(
          `Unexpected argument "${positionals[1]}"`,
          ExitCode.Usage,
        );
      }
      if (schema || out !== undefined || design !== undefined || designs) {
        throw new CliError(
          "capture does not accept --schema, --out, --design, or --designs",
          ExitCode.Usage,
        );
      }
      if (host !== undefined || port !== undefined) {
        throw new CliError(
          "capture does not accept --host or --port",
          ExitCode.Usage,
        );
      }
      if (variant !== undefined || selector !== undefined) {
        throw new CliError(
          "capture does not accept --variant or --selector",
          ExitCode.Usage,
        );
      }
      return {
        command: "capture",
        flags: {
          ...globals,
          selector: captureSelector,
          url,
        },
      };
    }
    case "validate": {
      const validateSelector = positionals[0];
      if (validateSelector === undefined) {
        throw new CliError(
          "Usage: motif validate <design/variant> [--json]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 1) {
        throw new CliError(
          `Unexpected argument "${positionals[1]}"`,
          ExitCode.Usage,
        );
      }
      if (schema || out !== undefined || design !== undefined || designs) {
        throw new CliError(
          "validate does not accept --schema, --out, --design, or --designs",
          ExitCode.Usage,
        );
      }
      if (host !== undefined || port !== undefined) {
        throw new CliError(
          "validate does not accept --host or --port",
          ExitCode.Usage,
        );
      }
      if (variant !== undefined || selector !== undefined) {
        throw new CliError(
          "validate does not accept --variant or --selector",
          ExitCode.Usage,
        );
      }
      return {
        command: "validate",
        flags: { ...globals, selector: validateSelector },
      };
    }
    case "export": {
      const recipe = positionals[0];
      if (recipe === undefined) {
        throw new CliError(
          "Usage: motif export <recipe> [--selector design/variant | --design id --variant id] [--json]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 1) {
        throw new CliError(
          `Unexpected argument "${positionals[1]}"`,
          ExitCode.Usage,
        );
      }
      if (schema || out !== undefined || designs) {
        throw new CliError(
          "export does not accept --schema, --out, or --designs",
          ExitCode.Usage,
        );
      }
      if (host !== undefined || port !== undefined) {
        throw new CliError(
          "export does not accept --host or --port",
          ExitCode.Usage,
        );
      }
      if (design !== undefined && selector !== undefined) {
        throw new CliError(
          "export accepts either --selector or --design/--variant, not both",
          ExitCode.Usage,
        );
      }
      return {
        command: "export",
        flags: {
          ...globals,
          recipe,
          selector,
          design,
          variant,
        },
      };
    }
    case "matrix": {
      const designId = positionals[0];
      if (designId === undefined) {
        throw new CliError(
          "Usage: motif matrix <design> [--arg key=v1,v2] [--format svg,png] [--json]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 1) {
        throw new CliError(
          `Unexpected argument "${positionals[1]}"`,
          ExitCode.Usage,
        );
      }
      if (schema) {
        throw new CliError("matrix does not accept --schema", ExitCode.Usage);
      }
      if (out !== undefined) {
        throw new CliError("matrix does not accept --out", ExitCode.Usage);
      }
      if (host !== undefined || port !== undefined) {
        throw new CliError(
          "matrix does not accept --host or --port",
          ExitCode.Usage,
        );
      }
      if (design !== undefined || designs) {
        throw new CliError(
          "matrix does not accept --design or --designs",
          ExitCode.Usage,
        );
      }
      if (variant !== undefined || selector !== undefined) {
        throw new CliError(
          "matrix does not accept --variant or --selector",
          ExitCode.Usage,
        );
      }
      if (tag !== undefined || status !== undefined) {
        throw new CliError(
          "matrix does not accept --tag or --status",
          ExitCode.Usage,
        );
      }
      return {
        command: "matrix",
        flags: {
          ...globals,
          designId,
          args: matrixArgs,
          formats,
        },
      };
    }
    case "diff": {
      const left = positionals[0];
      const right = positionals[1];
      if (left === undefined) {
        throw new CliError(
          "Usage: motif diff <left> <right> | motif diff <left> --against-baseline [--mode …] [--json]",
          ExitCode.Usage,
        );
      }
      if (!againstBaseline && right === undefined) {
        throw new CliError(
          "Usage: motif diff <leftSelector> <rightSelector> [--mode pixel|alpha|bounds] [--json]",
          ExitCode.Usage,
        );
      }
      if (againstBaseline && right !== undefined) {
        throw new CliError(
          "diff --against-baseline takes a single selector",
          ExitCode.Usage,
        );
      }
      if (positionals.length > (againstBaseline ? 1 : 2)) {
        throw new CliError(
          `Unexpected argument "${positionals[againstBaseline ? 1 : 2]}"`,
          ExitCode.Usage,
        );
      }
      if (schema) {
        throw new CliError("diff does not accept --schema", ExitCode.Usage);
      }
      if (out !== undefined) {
        throw new CliError("diff does not accept --out", ExitCode.Usage);
      }
      if (host !== undefined || port !== undefined) {
        throw new CliError(
          "diff does not accept --host or --port",
          ExitCode.Usage,
        );
      }
      if (design !== undefined || designs) {
        throw new CliError(
          "diff does not accept --design or --designs",
          ExitCode.Usage,
        );
      }
      if (variant !== undefined || selector !== undefined) {
        throw new CliError(
          "diff does not accept --variant or --selector",
          ExitCode.Usage,
        );
      }
      if (tag !== undefined || status !== undefined) {
        throw new CliError(
          "diff does not accept --tag or --status",
          ExitCode.Usage,
        );
      }
      return {
        command: "diff",
        flags: {
          ...globals,
          left,
          right,
          mode,
          againstBaseline,
        },
      };
    }
    case "doctor": {
      if (positionals.length > 0) {
        throw new CliError(
          `Unexpected argument "${positionals[0]}". doctor takes no positional arguments.`,
          ExitCode.Usage,
        );
      }
      if (
        schema ||
        out !== undefined ||
        design !== undefined ||
        designs ||
        host !== undefined ||
        port !== undefined ||
        variant !== undefined ||
        selector !== undefined ||
        tag !== undefined ||
        status !== undefined ||
        output ||
        screenshots
      ) {
        throw new CliError(
          "doctor does not accept --schema, --out, --output, --screenshots, --design, --designs, --host, --port, --variant, --selector, --tag, or --status",
          ExitCode.Usage,
        );
      }
      return {
        command: "doctor",
        flags: {
          ...globals,
          repairLinks,
        },
      };
    }
    case "clean": {
      if (positionals.length > 0) {
        throw new CliError(
          `Unexpected argument "${positionals[0]}". clean takes no positional arguments.`,
          ExitCode.Usage,
        );
      }
      if (
        schema ||
        out !== undefined ||
        design !== undefined ||
        designs ||
        host !== undefined ||
        port !== undefined ||
        variant !== undefined ||
        selector !== undefined ||
        tag !== undefined ||
        status !== undefined
      ) {
        throw new CliError(
          "clean does not accept --schema, --out, --design, --designs, --host, --port, --variant, --selector, --tag, or --status",
          ExitCode.Usage,
        );
      }
      return {
        command: "clean",
        flags: { ...globals, output, screenshots },
      };
    }
    case "graph": {
      if (positionals.length > 0) {
        throw new CliError(
          `Unexpected argument "${positionals[0]}". graph takes no positional arguments.`,
          ExitCode.Usage,
        );
      }
      return { command: "graph", flags: globals };
    }
    case "baseline": {
      const action = positionals[0];
      if (action !== "update" && action !== "status") {
        throw new CliError(
          "Usage: motif baseline <update|status> [--json]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 1) {
        throw new CliError(
          `Unexpected argument "${positionals[1]}"`,
          ExitCode.Usage,
        );
      }
      return {
        command: "baseline",
        flags: { ...globals, action },
      };
    }
    case "ci": {
      if (positionals.length > 0) {
        throw new CliError(
          `Unexpected argument "${positionals[0]}". ci takes no positional arguments.`,
          ExitCode.Usage,
        );
      }
      return { command: "ci", flags: globals };
    }
    case "mcp": {
      if (positionals.length > 0) {
        throw new CliError(
          `Unexpected argument "${positionals[0]}". mcp takes no positional arguments.`,
          ExitCode.Usage,
        );
      }
      return { command: "mcp", flags: globals };
    }
    case "serve": {
      if (positionals.length > 0) {
        throw new CliError(
          `Unexpected argument "${positionals[0]}". Usage: motif serve [--port n] [--root dir]`,
          ExitCode.Usage,
        );
      }
      return {
        command: "serve",
        flags: { ...globals, host, port },
      };
    }
    case "job": {
      const action = positionals[0];
      if (action !== "list") {
        throw new CliError(
          "Usage: motif job list [--json] [--port n] [--root dir]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 1) {
        throw new CliError(
          `Unexpected argument "${positionals[1]}"`,
          ExitCode.Usage,
        );
      }
      if (host !== undefined) {
        throw new CliError("job list does not accept --host", ExitCode.Usage);
      }
      return {
        command: "job",
        flags: { ...globals, port },
      };
    }
    case "project": {
      const action = positionals[0];
      if (action !== "migrate") {
        throw new CliError(
          "Usage: motif project migrate [--json] [--root dir]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 1) {
        throw new CliError(
          `Unexpected argument "${positionals[1]}"`,
          ExitCode.Usage,
        );
      }
      if (host !== undefined || port !== undefined) {
        throw new CliError(
          "project migrate does not accept --host or --port",
          ExitCode.Usage,
        );
      }
      return { command: "project", flags: globals };
    }
    case "discover": {
      if (host !== undefined || port !== undefined) {
        throw new CliError(
          "discover does not accept --host or --port",
          ExitCode.Usage,
        );
      }
      if (
        schema ||
        capsule ||
        output ||
        screenshots ||
        optimize ||
        service ||
        out !== undefined ||
        design !== undefined ||
        designs !== undefined ||
        variant !== undefined ||
        selector !== undefined ||
        tag !== undefined ||
        status !== undefined ||
        url !== undefined ||
        againstBaseline ||
        matrixArgs.length > 0
      ) {
        throw new CliError(
          "discover only accepts --dry-run, --json, and --root",
          ExitCode.Usage,
        );
      }
      const actionToken = positionals[0];
      if (actionToken === undefined) {
        return {
          command: "discover",
          flags: { ...globals, action: "inventory", dryRun },
        };
      }
      if (actionToken !== "assets" && actionToken !== "tokens") {
        throw new CliError(
          'Usage: motif discover [--dry-run] [--json] [--root dir] | motif discover assets|tokens [--json] [--root dir]',
          ExitCode.Usage,
        );
      }
      if (positionals.length > 1) {
        throw new CliError(
          `Unexpected argument "${positionals[1]}"`,
          ExitCode.Usage,
        );
      }
      if (dryRun && actionToken !== undefined) {
        throw new CliError(
          "--dry-run is only valid with motif discover (full inventory)",
          ExitCode.Usage,
        );
      }
      return {
        command: "discover",
        flags: { ...globals, action: actionToken, dryRun },
      };
    }
    case "palette": {
      if (host !== undefined || port !== undefined) {
        throw new CliError(
          "palette does not accept --host or --port",
          ExitCode.Usage,
        );
      }
      if (dryRun) {
        throw new CliError(
          "--dry-run is only valid with discover",
          ExitCode.Usage,
        );
      }
      if (
        schema ||
        capsule ||
        output ||
        screenshots ||
        optimize ||
        service ||
        out !== undefined ||
        design !== undefined ||
        designs !== undefined ||
        variant !== undefined ||
        selector !== undefined ||
        tag !== undefined ||
        status !== undefined ||
        url !== undefined ||
        againstBaseline ||
        matrixArgs.length > 0
      ) {
        throw new CliError(
          "palette only accepts --json and --root",
          ExitCode.Usage,
        );
      }
      const action = positionals[0];
      if (action !== "extract" && action !== "inspect") {
        throw new CliError(
          "Usage: motif palette extract <image> [--json] [--root dir] | motif palette inspect [--json] [--root dir]",
          ExitCode.Usage,
        );
      }
      if (action === "inspect") {
        if (positionals.length > 1) {
          throw new CliError(
            `Unexpected argument "${positionals[1]}"`,
            ExitCode.Usage,
          );
        }
        return {
          command: "palette",
          flags: { ...globals, action: "inspect", image: undefined },
        };
      }
      const image = positionals[1];
      if (image === undefined) {
        throw new CliError(
          "Usage: motif palette extract <image> [--json] [--root dir]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 2) {
        throw new CliError(
          `Unexpected argument "${positionals[2]}"`,
          ExitCode.Usage,
        );
      }
      return {
        command: "palette",
        flags: { ...globals, action: "extract", image },
      };
    }
    default: {
      const exhaustive: never = command;
      return exhaustive;
    }
  }
}
