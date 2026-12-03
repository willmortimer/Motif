import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { discoverChromeExecutable } from "./browser/discover-chrome.ts";
import { runBaseline } from "./commands/baseline.ts";
import { runBoard } from "./commands/board.ts";
import { runCapture } from "./commands/capture.ts";
import { runCi } from "./commands/ci.ts";
import { runClean } from "./commands/clean.ts";
import { runDiff } from "./commands/diff.ts";
import { runDoctor } from "./commands/doctor.ts";
import { runExport } from "./commands/export.ts";
import { runGraph } from "./commands/graph.ts";
import { runInit } from "./commands/init.ts";
import { CAPSULE_SKILL_FILENAMES } from "./templates/capsule-skills.ts";
import { runInspect } from "./commands/inspect.ts";
import { runList } from "./commands/list.ts";
import { runMatrix } from "./commands/matrix.ts";
import { runRender } from "./commands/render.ts";
import { runValidate } from "./commands/validate.ts";
import { ExitCode } from "./exit-codes.ts";
import { parseArgv } from "./parse-argv.ts";
import { CliError } from "./protocol.ts";
import { runCli } from "./index.ts";

const fixtureRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../project/fixtures/basic",
);

const brandIdentityRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../examples/brand-identity",
);

const adaptersGenerativeRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../examples/adapters-generative",
);

const tempDirs: string[] = [];

async function resetFixtureStore(): Promise<void> {
  const motif = path.join(fixtureRoot, ".motif");
  await Promise.all(
    ["cache", "objects", "motif.sqlite", "motif.sqlite-wal", "motif.sqlite-shm"].map(
      (name) => rm(path.join(motif, name), { recursive: true, force: true }),
    ),
  );
}

interface CapturedIo {
  code: number;
  stdout: string;
  stderr: string;
}

async function captureCliIo(argv: string[]): Promise<CapturedIo> {
  const stdoutChunks: string[] = [];
  const stderrChunks: string[] = [];
  const originalStdoutWrite = process.stdout.write.bind(process.stdout);
  const originalStderrWrite = process.stderr.write.bind(process.stderr);

  process.stdout.write = ((chunk) => {
    stdoutChunks.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk) => {
    stderrChunks.push(String(chunk));
    return true;
  }) as typeof process.stderr.write;

  try {
    const code = await runCli(argv);
    return {
      code,
      stdout: stdoutChunks.join(""),
      stderr: stderrChunks.join(""),
    };
  } finally {
    process.stdout.write = originalStdoutWrite;
    process.stderr.write = originalStderrWrite;
  }
}

function expectPureJsonStdout(stdout: string): unknown {
  const trimmed = stdout.trim();
  expect(trimmed.length).toBeGreaterThan(0);
  const parsed: unknown = JSON.parse(trimmed);
  expect(stdout).toBe(`${trimmed}\n`);
  return parsed;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("parseArgv", () => {
  it("parses init --capsule --root --json", () => {
    expect(
      parseArgv(["init", "--capsule", "--root", "/tmp/proj", "--json"]),
    ).toEqual({
      command: "init",
      flags: {
        json: true,
        root: "/tmp/proj",
        capsule: true,
      },
    });
  });

  it("parses list --json --root", () => {
    expect(parseArgv(["list", "--json", "--root", "/tmp/proj"])).toEqual({
      command: "list",
      flags: { json: true, root: "/tmp/proj", tag: undefined, status: undefined },
    });
  });

  it("parses list --tag and --status", () => {
    expect(
      parseArgv(["list", "--tag", "hero", "--json", "--root", "/tmp/proj"]),
    ).toEqual({
      command: "list",
      flags: {
        json: true,
        root: "/tmp/proj",
        tag: "hero",
        status: undefined,
      },
    });
    expect(parseArgv(["list", "--status", "candidate"])).toEqual({
      command: "list",
      flags: {
        json: false,
        root: undefined,
        tag: undefined,
        status: "candidate",
      },
    });
  });

  it("parses render --format with comma-separated values", () => {
    expect(
      parseArgv([
        "render",
        "hello/Primary",
        "--format",
        "svg,png,webp",
        "--root",
        "/tmp/proj",
      ]),
    ).toEqual({
      command: "render",
      flags: {
        json: false,
        root: "/tmp/proj",
        selector: "hello/Primary",
        formats: ["svg", "png", "webp"],
        out: undefined,
        optimize: false,
        service: false,
      },
    });
  });

  it("parses board brand-theme --design", () => {
    expect(
      parseArgv([
        "board",
        "brand-theme",
        "--design",
        "hello",
        "--json",
        "--root",
        "/tmp/proj",
      ]),
    ).toEqual({
      command: "board",
      flags: {
        json: true,
        root: "/tmp/proj",
        boardId: "brand-theme",
        design: "hello",
        designs: undefined,
        formats: ["svg"],
        out: undefined,
      },
    });
  });

  it("parses capture selector", () => {
    expect(
      parseArgv(["capture", "hello/Primary", "--json", "--root", "/tmp/proj"]),
    ).toEqual({
      command: "capture",
      flags: {
        json: true,
        root: "/tmp/proj",
        selector: "hello/Primary",
        url: undefined,
      },
    });
  });

  it("parses capture --url without selector", () => {
    expect(
      parseArgv([
        "capture",
        "--url",
        "http://127.0.0.1:6006/iframe.html?id=button--primary",
        "--json",
      ]),
    ).toEqual({
      command: "capture",
      flags: {
        json: true,
        root: undefined,
        selector: undefined,
        url: "http://127.0.0.1:6006/iframe.html?id=button--primary",
      },
    });
  });

  it("parses validate selector", () => {
    expect(
      parseArgv([
        "validate",
        "hello/Primary",
        "--json",
        "--root",
        "/tmp/proj",
      ]),
    ).toEqual({
      command: "validate",
      flags: {
        json: true,
        root: "/tmp/proj",
        selector: "hello/Primary",
      },
    });
  });

  it("parses export mark with selector", () => {
    expect(
      parseArgv([
        "export",
        "mark",
        "--selector",
        "hello/Primary",
        "--json",
        "--root",
        "/tmp/proj",
      ]),
    ).toEqual({
      command: "export",
      flags: {
        json: true,
        root: "/tmp/proj",
        recipe: "mark",
        selector: "hello/Primary",
        design: undefined,
        variant: undefined,
      },
    });
  });

  it("parses export app-icon with design and variant", () => {
    expect(
      parseArgv([
        "export",
        "app-icon",
        "--design",
        "hello",
        "--variant",
        "Primary",
        "--json",
      ]),
    ).toEqual({
      command: "export",
      flags: {
        json: true,
        root: undefined,
        recipe: "app-icon",
        selector: undefined,
        design: "hello",
        variant: "Primary",
      },
    });
  });

  it("rejects unsupported render formats", () => {
    expect(() =>
      parseArgv(["render", "hello/Primary", "--format", "pdf"]),
    ).toThrow(CliError);
  });

  it("parses dev --root --host --port", () => {
    expect(
      parseArgv(["dev", "--root", "/tmp/proj", "--host", "0.0.0.0", "--port", "5000"]),
    ).toEqual({
      command: "dev",
      flags: {
        json: false,
        root: "/tmp/proj",
        host: "0.0.0.0",
        port: 5000,
      },
    });
  });

  it("parses doctor --json --root", () => {
    expect(parseArgv(["doctor", "--json", "--root", "/tmp/proj"])).toEqual({
      command: "doctor",
      flags: { json: true, root: "/tmp/proj", repairLinks: false },
    });
  });

  it("parses doctor --repair-links", () => {
    expect(parseArgv(["doctor", "--repair-links", "--json"])).toEqual({
      command: "doctor",
      flags: { json: true, root: undefined, repairLinks: true },
    });
  });

  it("parses clean --output --screenshots", () => {
    expect(
      parseArgv([
        "clean",
        "--json",
        "--root",
        "/tmp/proj",
        "--output",
        "--screenshots",
      ]),
    ).toEqual({
      command: "clean",
      flags: {
        json: true,
        root: "/tmp/proj",
        output: true,
        screenshots: true,
      },
    });
  });

  it("parses matrix with --arg and --format", () => {
    expect(
      parseArgv([
        "matrix",
        "hello",
        "--arg",
        "color=#111,#222",
        "--format",
        "svg,png",
        "--json",
        "--root",
        "/tmp/proj",
      ]),
    ).toEqual({
      command: "matrix",
      flags: {
        json: true,
        root: "/tmp/proj",
        designId: "hello",
        args: ["color=#111,#222"],
        formats: ["svg", "png"],
      },
    });
  });

  it("parses diff with --mode", () => {
    expect(
      parseArgv([
        "diff",
        "hello/Primary",
        "hello/muted",
        "--mode",
        "bounds",
        "--json",
      ]),
    ).toEqual({
      command: "diff",
      flags: {
        json: true,
        root: undefined,
        left: "hello/Primary",
        right: "hello/muted",
        mode: "bounds",
        againstBaseline: false,
      },
    });
  });

  it("parses graph, baseline, ci, and mcp", () => {
    expect(parseArgv(["graph", "--json"])).toEqual({
      command: "graph",
      flags: { json: true, root: undefined },
    });
    expect(parseArgv(["baseline", "update", "--json"])).toEqual({
      command: "baseline",
      flags: { json: true, root: undefined, action: "update" },
    });
    expect(parseArgv(["baseline", "status"])).toEqual({
      command: "baseline",
      flags: { json: false, root: undefined, action: "status" },
    });
    expect(parseArgv(["ci", "--json", "--root", "/tmp/proj"])).toEqual({
      command: "ci",
      flags: { json: true, root: "/tmp/proj" },
    });
    expect(parseArgv(["mcp", "--root", "/tmp/proj"])).toEqual({
      command: "mcp",
      flags: { json: false, root: "/tmp/proj" },
    });
  });

  it("parses diff --against-baseline", () => {
    expect(
      parseArgv([
        "diff",
        "hello/Primary",
        "--against-baseline",
        "--mode",
        "bounds",
        "--json",
      ]),
    ).toEqual({
      command: "diff",
      flags: {
        json: true,
        root: undefined,
        left: "hello/Primary",
        right: undefined,
        mode: "bounds",
        againstBaseline: true,
      },
    });
  });

  it("rejects unknown commands", () => {
    expect(() => parseArgv(["bogus"])).toThrow(CliError);
    try {
      parseArgv(["bogus"]);
    } catch (error) {
      expect(error).toBeInstanceOf(CliError);
      expect((error as CliError).exitCode).toBe(ExitCode.Usage);
    }
  });
});

describe("runInit", () => {
  it("scaffolds integrated project files into a temp directory", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "motif-init-"));
    tempDirs.push(root);

    const result = await runInit(
      { json: true, root, capsule: false },
      { emit: false },
    );

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("integrated");
    expect(result.projectRoot).toBe(root);
    expect(result.files.map((file) => file.path).sort()).toEqual([
      ".gitignore",
      "AGENTS.md",
      "designs/example.design.ts",
      "motif.config.ts",
      "package.json",
    ]);
    expect(result.files.some((file) => file.path.startsWith("skills/"))).toBe(
      false,
    );

    const config = await readFile(path.join(root, "motif.config.ts"), "utf8");
    expect(config).toContain('from "@motif/core"');
    expect(config).toContain("defineConfig");

    const design = await readFile(
      path.join(root, "designs/example.design.ts"),
      "utf8",
    );
    expect(design).toContain('id: "example"');
    expect(design).toContain('adapter: "svg-string"');

    const agents = await readFile(path.join(root, "AGENTS.md"), "utf8");
    expect(agents).toContain("motif list --json");

    const gitignore = await readFile(path.join(root, ".gitignore"), "utf8");
    expect(gitignore).toContain(".motif/cache/");
    expect(gitignore).toContain(".motif/tmp/");

    const pkg = JSON.parse(
      await readFile(path.join(root, "package.json"), "utf8"),
    ) as { scripts?: { motif?: string } };
    expect(pkg.scripts?.motif).toBe("motif");

    await expect(
      runInit({ json: true, root, capsule: false }, { emit: false }),
    ).rejects.toBeInstanceOf(CliError);
  });

  it("scaffolds capsule mode under motif/", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "motif-capsule-"));
    tempDirs.push(root);

    const result = await runInit(
      { json: true, root, capsule: true },
      { emit: false },
    );

    expect(result.mode).toBe("capsule");
    expect(result.projectRoot).toBe(path.join(root, "motif"));
    expect(
      await readFile(path.join(root, "motif/motif.config.ts"), "utf8"),
    ).toContain("defineConfig");
    const pkg = JSON.parse(
      await readFile(path.join(root, "motif/package.json"), "utf8"),
    ) as { dependencies?: unknown; motif?: { runtime?: string } };
    expect(pkg.dependencies).toBeUndefined();
    expect(pkg.motif?.runtime).toBe("0.4.2");
  });

  it("capsule init copies agent skills and preserves edits on re-init", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "motif-capsule-skills-"));
    tempDirs.push(root);
    const capsuleRoot = path.join(root, "motif");

    const first = await runInit(
      { json: true, root, capsule: true },
      { emit: false },
    );

    const createdSkills = first.files.filter(
      (file) => file.path.startsWith("skills/") && file.action === "created",
    );
    expect(createdSkills.map((file) => file.path).sort()).toEqual(
      [...CAPSULE_SKILL_FILENAMES].map((name) => `skills/${name}`).sort(),
    );

    const discoverPath = path.join(capsuleRoot, "skills/motif-discover.md");
    const edited = "# Custom discover skill\nPreserved by capsule re-init.\n";
    await writeFile(discoverPath, edited, "utf8");

    for (const entry of await readdir(capsuleRoot, { withFileTypes: true })) {
      const entryPath = path.join(capsuleRoot, entry.name);
      if (entry.name === "skills") {
        for (const skill of await readdir(entryPath)) {
          if (skill !== "motif-discover.md") {
            await rm(path.join(entryPath, skill));
          }
        }
        continue;
      }
      await rm(entryPath, { recursive: true, force: true });
    }

    const second = await runInit(
      { json: true, root, capsule: true },
      { emit: false },
    );

    expect(await readFile(discoverPath, "utf8")).toBe(edited);
    expect(
      second.files.find((file) => file.path === "skills/motif-discover.md")
        ?.action,
    ).toBe("skipped");
    expect(
      second.files.filter(
        (file) => file.path.startsWith("skills/") && file.action === "created",
      ),
    ).toHaveLength(CAPSULE_SKILL_FILENAMES.length - 1);
  });

  it("leaves an existing host AGENTS.md unchanged", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "motif-init-agents-"));
    tempDirs.push(root);
    const original = "# Host agents\nDo not replace this file.\n";
    await writeFile(path.join(root, "AGENTS.md"), original, "utf8");

    const result = await runInit(
      { json: true, root, capsule: false },
      { emit: false },
    );

    expect(result.files.find((file) => file.path === "AGENTS.md")?.action).toBe(
      "skipped",
    );
    expect(await readFile(path.join(root, "AGENTS.md"), "utf8")).toBe(original);
  });
});

describe("brand-identity example", () => {
  it("lists signal and directory designs", async () => {
    const result = await runList(
      { json: true, root: brandIdentityRoot, tag: undefined, status: undefined },
      { emit: false },
    );

    expect(result.designs.map((design) => design.id)).toEqual([
      "tilde-home-directory",
      "tilde-home-signal",
    ]);
    expect(
      result.designs.find((design) => design.id === "tilde-home-signal")
        ?.variants,
    ).toBe(5);
  });

  it("renders tilde-home-signal/mint svg", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "motif-brand-"));
    tempDirs.push(outDir);

    const result = await runRender(
      {
        json: true,
        root: brandIdentityRoot,
        selector: "tilde-home-signal/mint",
        formats: ["svg"],
        out: outDir,
      optimize: false,
      },
      { emit: false },
    );

    expect(result.ok).toBe(true);
    expect(result.designId).toBe("tilde-home-signal");
    expect(result.variantId).toBe("mint");
    const svg = await readFile(result.artifacts[0]!.absolutePath, "utf8");
    expect(svg).toContain("#45DFA0");
    expect(svg).toContain("M 142 600");
  });
});

describe("runList", () => {
  it("returns hello and icon from the basic fixture", async () => {
    const result = await runList(
      { json: true, root: fixtureRoot, tag: undefined, status: undefined },
      { emit: false },
    );

    expect(result.ok).toBe(true);
    expect(result.projectRoot).toBe(fixtureRoot);
    expect(result.designs.map((design) => design.id)).toEqual([
      "hello",
      "icon",
    ]);
    expect(result.designs.find((design) => design.id === "hello")?.variants).toBe(
      4,
    );
    expect(result.boards.map((board) => board.id)).toEqual(["theme"]);
  });

  it("filters by --tag and --status", async () => {
    const byTag = await runList(
      { json: true, root: fixtureRoot, tag: "hero", status: undefined },
      { emit: false },
    );
    expect(byTag.matches).toEqual([{ designId: "hello", variantId: "Primary" }]);

    const byStatus = await runList(
      { json: true, root: fixtureRoot, tag: undefined, status: "candidate" },
      { emit: false },
    );
    expect(byStatus.matches).toEqual([
      { designId: "hello", variantId: "muted" },
    ]);
  });
});

describe("runInspect", () => {
  it("returns design metadata and schema when requested", async () => {
    const result = await runInspect(
      {
        json: true,
        root: fixtureRoot,
        selector: "hello",
        schema: true,
      },
      { emit: false },
    );

    expect(result.designId).toBe("hello");
    expect(result.title).toBe("Hello");
    expect(result.adapter).toBe("svg-string");
    expect(result.args).toEqual({
      color: { type: "color", default: "#000000" },
    });
    expect(result.variants.map((variant) => variant.id).sort()).toEqual([
      "ColorStudy/color-#111111",
      "ColorStudy/color-#222222",
      "Primary",
      "muted",
    ]);
  });

  it("exits design-discovery for missing design via runCli", async () => {
    const { code, stdout, stderr } = await captureCliIo([
      "inspect",
      "missing",
      "--json",
      "--root",
      fixtureRoot,
    ]);

    expect(code).toBe(ExitCode.DesignDiscovery);
    const parsed = expectPureJsonStdout(stdout) as {
      ok: false;
      error: string;
      designId: string;
    };
    expect(parsed.ok).toBe(false);
    expect(parsed.designId).toBe("missing");
    expect(stderr.trim().length).toBeGreaterThan(0);
  });
});

describe("runCli --json stdout purity", () => {
  it("emits one JSON document for list success", async () => {
    const { code, stdout } = await captureCliIo([
      "list",
      "--json",
      "--root",
      fixtureRoot,
    ]);

    expect(code).toBe(ExitCode.Ok);
    const parsed = expectPureJsonStdout(stdout) as { ok: true; designs: unknown[] };
    expect(parsed.ok).toBe(true);
    expect(parsed.designs.length).toBeGreaterThan(0);
  });

  it("emits one JSON document for inspect success", async () => {
    const { code, stdout } = await captureCliIo([
      "inspect",
      "hello",
      "--json",
      "--root",
      fixtureRoot,
    ]);

    expect(code).toBe(ExitCode.Ok);
    const parsed = expectPureJsonStdout(stdout) as { ok: true; designId: string };
    expect(parsed.designId).toBe("hello");
  });

  it("emits one JSON document for usage errors", async () => {
    const { code, stdout } = await captureCliIo(["bogus", "--json"]);

    expect(code).toBe(ExitCode.Usage);
    const parsed = expectPureJsonStdout(stdout) as { ok: false; error: string };
    expect(parsed.ok).toBe(false);
    expect(parsed.error.length).toBeGreaterThan(0);
  });

  it("emits one JSON document for render success without prose", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "motif-json-"));
    tempDirs.push(outDir);

    const { code, stdout } = await captureCliIo([
      "render",
      "hello/Primary",
      "--format",
      "svg",
      "--out",
      outDir,
      "--json",
      "--root",
      fixtureRoot,
    ]);

    expect(code).toBe(ExitCode.Ok);
    const parsed = expectPureJsonStdout(stdout) as {
      ok: true;
      designId: string;
      variantId: string;
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.designId).toBe("hello");
    expect(parsed.variantId).toBe("Primary");
  });
});

describe("runRender", () => {
  it("writes hello/Primary svg with a stable hash", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "motif-cli-"));
    tempDirs.push(outDir);
    await resetFixtureStore();

    const first = await runRender(
      {
        json: true,
        root: fixtureRoot,
        selector: "hello/Primary",
        formats: ["svg"],
        out: outDir,
      optimize: false,
      },
      { emit: false },
    );

    expect(first.ok).toBe(true);
    expect(first.designId).toBe("hello");
    expect(first.variantId).toBe("Primary");
    expect(first.cache).toBe("miss");
    expect(first.artifacts).toHaveLength(1);

    const artifact = first.artifacts[0];
    expect(artifact).toBeDefined();
    if (!artifact) {
      throw new Error("expected artifact");
    }

    expect(artifact.format).toBe("svg");
    expect(artifact.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(artifact.sha256).toBe(artifact.hash);
    expect(artifact.width).toBe(100);
    expect(artifact.height).toBe(100);
    expect(artifact.path).toBe(artifact.absolutePath);

    const svg = await readFile(artifact.absolutePath, "utf8");
    expect(svg).toContain("<svg");
    expect(svg).toContain("#ff0000");

    const second = await runRender(
      {
        json: true,
        root: fixtureRoot,
        selector: "tag:hero",
        formats: ["svg"],
        out: outDir,
      optimize: false,
      },
      { emit: false },
    );
    expect(second.variantId).toBe("Primary");
    expect(second.cache).toBe("hit");
    expect(second.artifacts[0]?.hash).toBe(artifact.hash);
    expect(await readFile(second.artifacts[0]!.absolutePath, "utf8")).toBe(svg);
  });

  it("reports cache miss then hit for a repeated render", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "motif-cli-cache-"));
    tempDirs.push(outDir);
    await resetFixtureStore();

    const miss = await runRender(
      {
        json: true,
        root: fixtureRoot,
        selector: "hello/muted",
        formats: ["svg"],
        out: outDir,
      optimize: false,
      },
      { emit: false },
    );
    expect(miss.cache).toBe("miss");

    const hit = await runRender(
      {
        json: true,
        root: fixtureRoot,
        selector: "hello/muted",
        formats: ["svg"],
        out: outDir,
      optimize: false,
      },
      { emit: false },
    );
    expect(hit.cache).toBe("hit");
    expect(hit.artifacts[0]?.hash).toBe(miss.artifacts[0]?.hash);
  });

  it("rejects ambiguous tag selectors", async () => {
    await expect(
      runRender(
        {
          json: true,
          root: fixtureRoot,
          selector: "tag:brand",
          formats: ["svg"],
          out: undefined,
        optimize: false,
        },
        { emit: false },
      ),
    ).rejects.toMatchObject({
      exitCode: ExitCode.Usage,
      details: {
        matches: [
          { designId: "hello", variantId: "muted" },
          { designId: "hello", variantId: "Primary" },
        ],
      },
    });
  });

  it("writes hello/Primary svg, png, and webp with canvas dimensions", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "motif-cli-"));
    tempDirs.push(outDir);

    const result = await runRender(
      {
        json: true,
        root: fixtureRoot,
        selector: "hello/Primary",
        formats: ["svg", "png", "webp"],
        out: outDir,
      optimize: false,
      },
      { emit: false },
    );

    expect(result.artifacts.map((artifact) => artifact.format)).toEqual([
      "svg",
      "png",
      "webp",
    ]);

    for (const artifact of result.artifacts) {
      expect(artifact.width).toBe(100);
      expect(artifact.height).toBe(100);
      expect(artifact.hash).toMatch(/^[a-f0-9]{64}$/);
      expect(artifact.sha256).toBe(artifact.hash);
    }

    const png = result.artifacts.find((artifact) => artifact.format === "png");
    const webp = result.artifacts.find((artifact) => artifact.format === "webp");
    expect(png).toBeDefined();
    expect(webp).toBeDefined();
    if (!png || !webp) {
      throw new Error("expected png and webp artifacts");
    }

    const pngBytes = await readFile(png.absolutePath);
    const webpBytes = await readFile(webp.absolutePath);
    expect(pngBytes[0]).toBe(0x89);
    expect(pngBytes[1]).toBe(0x50);
    expect(pngBytes[2]).toBe(0x4e);
    expect(pngBytes[3]).toBe(0x47);
    expect(webpBytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(webpBytes.subarray(8, 12).toString("ascii")).toBe("WEBP");
  });

  it("writes canvas-2d PNG without requiring SVG", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "motif-cli-canvas-"));
    tempDirs.push(outDir);

    const result = await runRender(
      {
        json: true,
        root: adaptersGenerativeRoot,
        selector: "gradient-grid/primary",
        formats: ["png"],
        out: outDir,
        optimize: false,
      },
      { emit: false },
    );

    expect(result.ok).toBe(true);
    expect(result.designId).toBe("gradient-grid");
    expect(result.variantId).toBe("primary");
    expect(result.artifacts).toHaveLength(1);
    const artifact = result.artifacts[0];
    expect(artifact?.format).toBe("png");
    expect(artifact?.width).toBe(256);
    expect(artifact?.height).toBe(256);
    if (!artifact) {
      throw new Error("expected png artifact");
    }
    const pngBytes = await readFile(artifact.absolutePath);
    expect(pngBytes[0]).toBe(0x89);
    expect(pngBytes[1]).toBe(0x50);
  });
});

describe("runBoard", () => {
  it("writes brand-theme svg with hex swatches", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "motif-board-"));
    tempDirs.push(outDir);

    const result = await runBoard(
      {
        json: true,
        root: fixtureRoot,
        boardId: "brand-theme",
        design: "hello",
        designs: undefined,
        formats: ["svg"],
        out: outDir,
      },
      { emit: false },
    );

    expect(result.ok).toBe(true);
    expect(result.boardId).toBe("brand-theme");
    const artifact = result.artifacts[0];
    expect(artifact).toBeDefined();
    if (!artifact) {
      throw new Error("expected artifact");
    }

    const svg = await readFile(artifact.absolutePath, "utf8");
    expect(svg).toContain("<svg");
    expect(svg).toMatch(/#[0-9a-fA-F]{6}/);
    expect(svg).toContain("124px");
    expect(svg).toContain("Monochrome");
    expect(artifact.hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("writes contact-sheet for hello variants", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "motif-board-"));
    tempDirs.push(outDir);

    const result = await runBoard(
      {
        json: true,
        root: fixtureRoot,
        boardId: "contact-sheet",
        design: "hello",
        designs: undefined,
        formats: ["svg"],
        out: outDir,
      },
      { emit: false },
    );

    const svg = await readFile(result.artifacts[0]!.absolutePath, "utf8");
    expect(svg).toContain("Primary");
    expect(svg).toContain("muted");
    expect(svg.length).toBeGreaterThan(200);
  });

  it("writes identity-comparison for hello and icon", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "motif-board-"));
    tempDirs.push(outDir);

    const result = await runBoard(
      {
        json: true,
        root: fixtureRoot,
        boardId: "identity-comparison",
        design: undefined,
        designs: ["hello", "icon"],
        formats: ["svg"],
        out: outDir,
      },
      { emit: false },
    );

    const svg = await readFile(result.artifacts[0]!.absolutePath, "utf8");
    expect(svg).toContain("2-up comparison");
    expect(svg).toContain("hello");
    expect(svg).toContain("icon");
  });

  it("renders project theme board", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "motif-board-"));
    tempDirs.push(outDir);

    const result = await runBoard(
      {
        json: true,
        root: fixtureRoot,
        boardId: "theme",
        design: undefined,
        designs: undefined,
        formats: ["svg"],
        out: outDir,
      },
      { emit: false },
    );

    const svg = await readFile(result.artifacts[0]!.absolutePath, "utf8");
    expect(svg).toContain("Theme Board");
    expect(svg).toContain("#ff0000");
  });
});

describe("runValidate", () => {
  it("passes hello/Primary from the basic fixture", async () => {
    const result = await runValidate(
      {
        json: true,
        root: fixtureRoot,
        selector: "hello/Primary",
      },
      { emit: false },
    );

    expect(result.ok).toBe(true);
    expect(result.designId).toBe("hello");
    expect(result.variantId).toBe("Primary");
    expect(result.issues).toEqual([]);
  });
});

describe("runExport", () => {
  it("writes mark svg and png under export tree", async () => {
    const result = await runExport(
      {
        json: true,
        root: fixtureRoot,
        recipe: "mark",
        selector: "hello/Primary",
        design: undefined,
        variant: undefined,
      },
      { emit: false },
    );

    expect(result.ok).toBe(true);
    expect(result.recipe).toBe("mark");
    expect(result.artifacts.map((artifact) => artifact.format)).toEqual([
      "svg",
      "png",
      "json",
    ]);
    expect(result.outputDir).toContain(".motif/output/export/hello/Primary/mark");

    for (const artifact of result.artifacts) {
      expect(artifact.path).toContain(".motif/output/export/hello/Primary/mark/");
      expect(artifact.hash).toMatch(/^[a-f0-9]{64}$/);
      const bytes = await readFile(artifact.absolutePath);
      expect(bytes.byteLength).toBeGreaterThan(0);
    }
  });

  it("writes app-icon svg and png at 1024×1024", async () => {
    const result = await runExport(
      {
        json: true,
        root: fixtureRoot,
        recipe: "app-icon",
        selector: "hello/Primary",
        design: undefined,
        variant: undefined,
      },
      { emit: false },
    );

    expect(result.recipe).toBe("app-icon");
    expect(result.artifacts.length).toBeGreaterThanOrEqual(2);

    const svgArtifact = result.artifacts.find(
      (artifact) => artifact.format === "svg",
    );
    expect(svgArtifact?.width).toBe(1024);
    expect(svgArtifact?.height).toBe(1024);

    const svg = await readFile(svgArtifact!.absolutePath, "utf8");
    expect(svg).toContain('width="1024"');
    expect(svg).toContain('transform="translate(84 84)');
    expect(svg).not.toMatch(/clip-path|mask/i);
  });

  it(
    "writes favicon package with ico and provenance",
    async () => {
      const result = await runExport(
        {
          json: true,
          root: fixtureRoot,
          recipe: "favicon",
          selector: "hello/Primary",
          design: undefined,
          variant: undefined,
        },
        { emit: false },
      );

      expect(result.recipe).toBe("favicon");
      const formats = result.artifacts.map((artifact) => artifact.format);
      expect(formats).toEqual(
        expect.arrayContaining(["svg", "png", "ico", "webmanifest", "json"]),
      );
      expect(
        result.artifacts.some((artifact) =>
          artifact.path.endsWith("provenance.json"),
        ),
      ).toBe(true);
    },
    90_000,
  );
});

describe("runCapture", () => {
  it(
    "smoke-captures hello/Primary when Chrome is available",
    async (ctx) => {
      const chrome = await discoverChromeExecutable();
      if (!chrome) {
        ctx.skip();
        return;
      }

      const result = await runCapture(
        {
          json: true,
          root: fixtureRoot,
          selector: "hello/Primary",
          url: undefined,
        },
        { emit: false },
      );

      expect(result.ok).toBe(true);
      expect(result.designId).toBe("hello");
      expect(result.variantId).toBe("Primary");
      expect(result.width).toBe(1024);
      expect(result.height).toBe(1024);
      expect(result.hash).toMatch(/^[a-f0-9]{64}$/);

      const bytes = await readFile(result.absolutePath);
      expect(bytes[0]).toBe(0x89);
      expect(bytes[1]).toBe(0x50);
      expect(bytes[2]).toBe(0x4e);
      expect(bytes[3]).toBe(0x47);
    },
    60_000,
  );
});

describe("runDoctor", () => {
  it(
    "returns parseable JSON with expected keys for a valid project",
    async () => {
    const result = await runDoctor(
      { json: true, root: fixtureRoot, repairLinks: false },
      { emit: false },
    );

    expect(result.ok).toBe(true);
    expect(result.nodeVersion).toMatch(/^v\d+/);
    expect(result.motifPackageVersions["@motif/cli"]).toBe("0.0.0");
    expect(result.projectRoot).toBe(fixtureRoot);
    expect(result.configFound).toBe(true);
    expect(result.designsCount).toBeGreaterThan(0);
    expect(result.boardsCount).toBeGreaterThan(0);
    expect(result.chrome).toEqual(
      expect.objectContaining({ found: expect.any(Boolean) }),
    );
    expect(result.adapters).toEqual(
      expect.arrayContaining(["raw-svg", "svg-string", "svg-jsx", "mjs"]),
    );

    const { code, stdout } = await captureCliIo([
      "doctor",
      "--json",
      "--root",
      fixtureRoot,
    ]);
    expect(code).toBe(ExitCode.Ok);
    const parsed = expectPureJsonStdout(stdout) as Record<string, unknown>;
    const keys = Object.keys(parsed)
      .filter(
        (key) =>
          key !== "typography" &&
          key !== "motifRuntimeVersion" &&
          key !== "pythonPath" &&
          key !== "motifSvgPath" &&
          key !== "runtimePin" &&
          key !== "runtimeSource" &&
          key !== "runtimeRoot" &&
          key !== "runtimeOverride",
      )
      .sort();
    expect(keys).toEqual(
      [
        "adapters",
        "boardsCount",
        "chrome",
        "configFound",
        "designsCount",
        "motifPackageVersions",
        "nativeSvg",
        "nodeVersion",
        "ok",
        "projectRoot",
        "warnings",
      ].sort(),
    );
    expect(Array.isArray(parsed.warnings)).toBe(true);
    if (parsed.typography !== undefined) {
      expect(parsed.typography).toEqual(
        expect.objectContaining({
          fonttools: expect.any(Boolean),
          uharfbuzz: expect.any(Boolean),
          shaping: expect.stringMatching(/^(available|unavailable)$/),
        }),
      );
    }
  },
    30_000,
  );

  it(
    "reports ok:false when config is missing",
    async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "motif-doctor-"));
    tempDirs.push(root);

    const result = await runDoctor(
      { json: true, root, repairLinks: false },
      { emit: false },
    );

    expect(result.ok).toBe(false);
    expect(result.configFound).toBe(false);
    expect(result.designsCount).toBe(0);
    expect(result.boardsCount).toBe(0);
  },
    30_000,
  );
});

describe("runClean", () => {
  it("creates motif dirs then removes cache/tmp by default", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "motif-clean-"));
    tempDirs.push(root);

    const cacheDir = path.join(root, ".motif", "cache");
    const tmpDir = path.join(root, ".motif", "tmp");
    const outputDir = path.join(root, ".motif", "output");
    const screenshotsDir = path.join(root, ".motif", "screenshots");

    await mkdir(cacheDir, { recursive: true });
    await mkdir(tmpDir, { recursive: true });
    await mkdir(outputDir, { recursive: true });
    await mkdir(screenshotsDir, { recursive: true });

    const result = await runClean({ json: true, root, output: false, screenshots: false }, { emit: false });

    expect(result.ok).toBe(true);
    expect(result.removed.sort()).toEqual([".motif/cache", ".motif/tmp"]);

    await expect(readFile(outputDir)).rejects.toThrow();
    await expect(readFile(screenshotsDir)).rejects.toThrow();
  });

  it("removes output and screenshots when requested", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "motif-clean-all-"));
    tempDirs.push(root);

    await mkdir(path.join(root, ".motif", "cache"), { recursive: true });
    await mkdir(path.join(root, ".motif", "tmp"), { recursive: true });
    await mkdir(path.join(root, ".motif", "output"), { recursive: true });
    await mkdir(path.join(root, ".motif", "screenshots"), { recursive: true });

    const result = await runClean(
      { json: true, root, output: true, screenshots: true },
      { emit: false },
    );

    expect(result.removed.sort()).toEqual([
      ".motif/cache",
      ".motif/output",
      ".motif/screenshots",
      ".motif/tmp",
    ]);
  });
});

describe("runMatrix", () => {
  it(
    "renders hello ColorStudy matrix cells to svg+png",
    async () => {
      const result = await runMatrix(
        {
          json: true,
          root: fixtureRoot,
          designId: "hello",
          args: [],
          formats: ["svg", "png"],
        },
        { emit: false },
      );

      expect(result.ok).toBe(true);
      expect(result.designId).toBe("hello");
      expect(result.cache).toMatch(/^(hit|miss)$/);
      expect(result.cells).toHaveLength(2);
      expect(result.cells.map((cell) => cell.selector)).toEqual([
        "hello/ColorStudy/color-#111111",
        "hello/ColorStudy/color-#222222",
      ]);
      expect(result.artifacts).toHaveLength(4);

      for (const cell of result.cells) {
        expect(cell.matrixId).toBe("ColorStudy");
        expect(cell.cache).toMatch(/^(hit|miss)$/);
        expect(cell.artifacts.map((artifact) => artifact.format)).toEqual([
          "svg",
          "png",
        ]);
        for (const artifact of cell.artifacts) {
          expect(artifact.path).toContain(".motif/output/matrix/hello/");
          expect(artifact.hash).toMatch(/^[a-f0-9]{64}$/);
          const bytes = await readFile(artifact.absolutePath);
          expect(bytes.byteLength).toBeGreaterThan(0);
        }
      }
    },
    30_000,
  );
});

describe("runDiff", () => {
  it(
    "compares hello/Primary vs hello/muted in bounds and pixel modes",
    async () => {
      const bounds = await runDiff(
        {
          json: true,
          root: fixtureRoot,
          left: "hello/Primary",
          right: "hello/muted",
          mode: "bounds",
          againstBaseline: false,
        },
        { emit: false },
      );

      expect(bounds.ok).toBe(true);
      expect(bounds.mode).toBe("bounds");
      expect(bounds.different).toBe(false);
      expect(bounds.metrics).toMatchObject({
        left: { width: 100, height: 100 },
        right: { width: 100, height: 100 },
        widthDelta: 0,
        heightDelta: 0,
        viewBoxEqual: true,
      });
      expect(bounds.artifacts).toBeUndefined();

      const pixel = await runDiff(
        {
          json: true,
          root: fixtureRoot,
          left: "hello/Primary",
          right: "hello/muted",
          mode: "pixel",
          againstBaseline: false,
        },
        { emit: false },
      );

      expect(pixel.ok).toBe(true);
      expect(pixel.mode).toBe("pixel");
      expect(pixel.different).toBe(true);
      expect(pixel.metrics).toMatchObject({
        width: 100,
        height: 100,
        totalPixels: 10_000,
      });
      expect(
        "changedPixels" in pixel.metrics ? pixel.metrics.changedPixels : 0,
      ).toBeGreaterThan(0);
      expect(pixel.artifacts).toHaveLength(1);
      const preview = pixel.artifacts?.[0];
      expect(preview?.path).toContain(".motif/output/diff/");
      const previewBytes = await readFile(preview!.absolutePath);
      expect(previewBytes[0]).toBe(0x89);
    },
    30_000,
  );
});

describe("runGraph / runBaseline / runCi", () => {
  it("emits a board dependency graph for the basic fixture", async () => {
    const graph = await runGraph(
      { json: true, root: fixtureRoot },
      { emit: false },
    );
    expect(graph.ok).toBe(true);
    expect(graph.nodes.some((node) => node.id === "design:hello")).toBe(true);
    expect(graph.nodes.some((node) => node.id === "board:brand-theme")).toBe(
      true,
    );
    expect(graph.edges.length).toBeGreaterThan(0);
  });

  it(
    "updates baselines and diffs against them",
    async () => {
      const updated = await runBaseline(
        { json: true, root: fixtureRoot, action: "update" },
        { emit: false },
      );
      expect(updated.ok).toBe(true);
      expect(updated.updated.length).toBeGreaterThan(0);

      const status = await runBaseline(
        { json: true, root: fixtureRoot, action: "status" },
        { emit: false },
      );
      expect(status.missing).toEqual([]);

      const against = await runDiff(
        {
          json: true,
          root: fixtureRoot,
          left: "hello/Primary",
          right: undefined,
          mode: "bounds",
          againstBaseline: true,
        },
        { emit: false },
      );
      expect(against.againstBaseline).toBe(true);
      expect(against.different).toBe(false);
      expect(against.right.selector).toBe("baseline:hello/Primary");
    },
    30_000,
  );

  it(
    "writes a CI artifact bundle with graph and annotations",
    async () => {
      const result = await runCi(
        { json: true, root: fixtureRoot },
        { emit: false },
      );
      expect(result.ok).toBe(true);
      expect(result.graphNodes).toBeGreaterThan(0);
      expect(result.annotations.length).toBeGreaterThan(0);
      const summary = JSON.parse(
        await readFile(path.join(fixtureRoot, result.summaryPath), "utf8"),
      ) as { graph?: { nodes?: unknown[] }; annotations?: unknown[] };
      expect(summary.graph?.nodes?.length).toBeGreaterThan(0);
      expect(summary.annotations?.length).toBeGreaterThan(0);
    },
    60_000,
  );
});
