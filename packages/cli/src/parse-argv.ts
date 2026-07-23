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
  | "clean";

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

export type RenderFormat = "svg" | "png" | "webp";

export interface RenderFlags extends GlobalFlags {
  selector: string;
  formats: RenderFormat[];
  out: string | undefined;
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
  selector: string;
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

export type DoctorFlags = GlobalFlags;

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
  right: string;
  mode: DiffMode;
}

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
  | { command: "clean"; flags: CleanFlags };

const SUPPORTED_RENDER_FORMATS = new Set<RenderFormat>(["svg", "png", "webp"]);
const SUPPORTED_DIFF_MODES = new Set<DiffMode>(["pixel", "alpha", "bounds"]);

const USAGE =
  "Usage: motif <init|list|inspect|render|dev|board|capture|validate|export|matrix|diff|doctor|clean> [options]";

const HELP_TEXT = `${USAGE}

Commands:
  init                 Scaffold motif.config.ts, designs/, AGENTS.md
  list                 List designs, variants, and boards [--tag|--status]
  inspect <selector>   Show design metadata (--schema for args)
  render <selector>    Render SVG/PNG/WebP to .motif/output
  dev                  Start the local Preact gallery
  board <id>           brand-theme | contact-sheet | identity-comparison | project boards
  capture <selector>   Screenshot /render via Puppeteer Core
  validate <selector>  Render then check vector safety policies
  export <recipe>      Recipes: mark | app-icon
  matrix <design>      Expand variantMatrix / --arg and render combinations
  diff <left> <right>  Compare two selectors (--mode pixel|alpha|bounds)
  doctor               Report environment, project, Chrome, and adapter health
  clean                Remove .motif/cache and .motif/tmp [--output] [--screenshots]

Global flags: --json  --root <path>`;

function parseRenderFormats(value: string): RenderFormat[] {
  const requested = value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (requested.length === 0) {
    throw new CliError(
      "At least one format is required (svg, png, webp).",
      ExitCode.Usage,
    );
  }

  const formats: RenderFormat[] = [];
  for (const format of requested) {
    if (!SUPPORTED_RENDER_FORMATS.has(format as RenderFormat)) {
      throw new CliError(
        `Unsupported format "${format}". Expected comma-separated svg, png, and/or webp.`,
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
    command !== "clean"
  ) {
    throw new CliError(
      `Unknown command "${command}". Expected init, list, inspect, render, dev, board, capture, validate, export, matrix, diff, doctor, or clean.`,
      ExitCode.Usage,
    );
  }

  let json = false;
  let root: string | undefined;
  let output = false;
  let screenshots = false;
  let capsule = false;
  let schema = false;
  let formats: RenderFormat[] = ["svg"];
  let out: string | undefined;
  let host: string | undefined;
  let port: number | undefined;
  let design: string | undefined;
  let designs: string[] | undefined;
  let variant: string | undefined;
  let selector: string | undefined;
  let tag: string | undefined;
  let status: string | undefined;
  let mode: DiffMode = "pixel";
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
          "Usage: motif render <design/variant|tag:…|status:…> [--format svg,png,webp] [--out dir] [--json]",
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
      if (host !== undefined || port !== undefined) {
        throw new CliError(
          "render does not accept --host or --port",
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
        flags: { ...globals, selector, formats, out },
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
      if (captureSelector === undefined) {
        throw new CliError(
          "Usage: motif capture <design/variant> [--json]",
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
        flags: { ...globals, selector: captureSelector },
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
      if (left === undefined || right === undefined) {
        throw new CliError(
          "Usage: motif diff <leftSelector> <rightSelector> [--mode pixel|alpha|bounds] [--json]",
          ExitCode.Usage,
        );
      }
      if (positionals.length > 2) {
        throw new CliError(
          `Unexpected argument "${positionals[2]}"`,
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
        flags: globals,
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
    default: {
      const exhaustive: never = command;
      return exhaustive;
    }
  }
}
