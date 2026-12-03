/** Scaffold file contents for `motif init`. */

export const MOTIF_CONFIG_TS = `import { defineConfig } from "@motif/core";

export default defineConfig({
  designs: ["designs/**/*.design.ts", "designs/**/*.svg"],
  boards: ["designs/boards/**/*.board.ts"],
  cache: {
    directory: ".motif/cache",
  },
});
`;

export const EXAMPLE_DESIGN_TS = `import { defineDesign, defineVariant } from "@motif/core";

export default defineDesign({
  id: "example",
  title: "Example mark",
  description: "A simple SVG string mark scaffolded by motif init.",
  adapter: "svg-string",
  canvas: { width: 256, height: 256, background: "transparent" },
  args: {
    foreground: { type: "color", default: "#111111" },
    accent: { type: "color", default: "#2563eb" },
  },
  render(ctx) {
    const { foreground, accent } = ctx.args;
    return \`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" role="img">
  <title>Example mark</title>
  <circle cx="128" cy="128" r="96" fill="none" stroke="\${foreground}" stroke-width="16"/>
  <circle cx="128" cy="128" r="40" fill="\${accent}"/>
</svg>\`;
  },
});

export const Default = defineVariant({
  id: "default",
  title: "Default",
  status: "featured",
  args: {},
});
`;

export const GITIGNORE = `# Motif generated workspaces
node_modules/
.motif/cache/
.motif/tmp/
.motif/objects/
.motif/motif.sqlite
.motif/output/
`;

export const PACKAGE_JSON = `{
  "name": "motif-project",
  "private": true,
  "type": "module",
  "scripts": {
    "motif": "motif"
  },
  "devDependencies": {
    "@motif/cli": "*",
    "@motif/core": "*"
  }
}
`;

export const CAPSULE_PACKAGE_JSON = `{
  "private": true,
  "motif": {
    "runtime": "0.4.2"
  }
}
`;

/**
 * Generated AGENTS.md adapted from docs/AGENTS.md.
 * Keep command vocabulary aligned with the Motif CLI surface.
 */
export const AGENTS_MD = `# Motif Agent Instructions

Use Motif to author, render, compare, inspect, validate, and export visual artifacts in this repository.

The primary source files are ordinary project files. Generated outputs live under \`.motif/\` unless an export recipe explicitly writes to an application asset directory.

## Launcher and runtime

- Global launcher: \`~/.local/bin/motif\` reads \`package.json\` → \`motif.runtime\` (pinned **0.4.2**) and execs \`~/.local/share/motif/versions/<pin>/.../motif.mjs\`.
- A missing pinned version directory is an error; the launcher does **not** fall back to a git checkout.
- \`MOTIF_RUNTIME\` is the only override; \`motif doctor --json\` reports \`runtimeOverride\` only when you set it.
- \`motif doctor --repair-links\` rewrites stale capsule \`node_modules/@motif/*\` symlinks; doctor does not repair links unless you pass that flag.
- \`motif dev\` prints the bound gallery URL. It reuses \`127.0.0.1:4781\` only when project root and runtime version match an already-running service. Interrupt closes the gallery and stops only the service that same \`motif dev\` started.

## MCP and loopback service

Service-backed MCP tools need the Motif loopback API on \`127.0.0.1:4781\` (\`motif serve\`, or \`motif dev\` when it starts the service). Image-producing observe tools return image content when an artifact is produced.

Codex / Claude Code (capsule root, not the host repo root when this project is a capsule):

\`\`\`bash
~/.local/bin/motif mcp --root <capsule>
\`\`\`

\`compare_artifacts\` compares **stored artifact ids** (not inline RGBA). \`evaluate\` does not accept raster arrays — use \`compare_artifacts\` for visual comparison.

Observation kinds that work today: \`artwork\`, \`actual-size\`, \`contours\`, \`construction\` (text legend). \`boundary-difference\` and \`evaluation-board\` return \`observation_unavailable\`.

## Discovery (host projects)

In \`motif.config.ts\`, optional \`discovery.hostRoot\` is **relative** to the capsule (e.g. \`".."\`). When \`hostRoot\` is set, \`discovery.include\` is **required**. \`motif discover --json\` reports \`projectRoot\` as the capsule and \`hostRoot\` as the absolute host path; scanned paths are relative to the host. Do not scan the whole host without an explicit \`include\` glob.

## Common commands

\`\`\`bash
motif doctor --json
motif list --json
motif discover --json
motif discover assets --json
motif discover tokens --json
motif palette extract <png-path> --json
motif inspect <selector> --schema --json
motif render <selector> --format svg,png,webp,jpeg,avif --json
motif dev
motif capture <selector> --json
motif matrix <design> --json
motif board <board-id> --json
motif board brand-theme --design <design> --json
motif board identity-comparison --designs <a>,<b> --json
motif board safe-area --design <design> --json
motif board app-mockup --design <design> --json
motif diff <left> <right> --mode bounds|pixel|alpha --json
motif validate <selector> --json
motif export <recipe> --selector <design>/<variant> --json
motif capture --url <storybook-iframe-url> --json
motif graph --json
motif baseline update|status --json
motif diff <selector> --against-baseline --mode bounds|pixel|alpha --json
motif ci --json
motif serve
motif job list --json
motif project migrate --json
motif clean [--output] [--screenshots]
motif mcp [--root <dir>]
\`\`\`

Recipes for \`motif export\`: \`mark\`, \`app-icon\`, \`favicon\`, \`ios-app-icon\`, \`android-icon\`, \`macos-icon\`, \`social-card\`.

## Selectors

\`\`\`text
<design>/<variant>     # e.g. example/default
tag:<name>             # e.g. tag:featured
status:<name>          # e.g. status:candidate
\`\`\`

## Workflow

1. Discover existing designs and variants.
2. Inspect the design schema.
3. Read the source file before editing it.
4. Preserve curated and final variants unless the user explicitly asks to replace them.
5. Create new exploratory variants rather than overwriting selected candidates.
6. Render after meaningful changes.
7. Inspect both the image and structured metadata.
8. Preview marks at small actual sizes.
9. Use boards or contact sheets when presenting multiple candidates.
10. Validate before exporting production assets.
11. Report the exact selectors and output paths.

## Source conventions

Typical files:

\`\`\`text
designs/**/*.design.ts
designs/**/*.design.tsx
designs/**/*.design.mjs
designs/**/*.svg
designs/boards/**/*.board.tsx
\`\`\`

Project configuration:

\`\`\`text
motif.config.ts
\`\`\`

Generated files:

\`\`\`text
.motif/cache/
.motif/output/
.motif/screenshots/
\`\`\`

## Determinism

Always use explicit values when a design is procedural:

- Seed
- Time
- Frame
- FPS
- Canvas size
- Device pixel ratio

Do not use uncontrolled global randomness.

## Variant conventions

Statuses:

\`\`\`text
exploratory
candidate
featured
rejected
final
\`\`\`

Prefer:

- Descriptive IDs
- Stable parameter names
- Small focused matrices
- Curated named variants for important candidates
- Deterministic generated IDs

Avoid:

- Renaming final variants without reason
- Deleting rejected variants when they remain useful evidence
- Generating thousands of combinations without filters
- Hiding major visual changes inside unrelated refactors

## Output discipline

When invoking CLI commands programmatically:

- Use \`--json\`
- Parse stdout as JSON
- Treat stderr as diagnostics
- Check the exit code
- Verify artifact hashes and paths
- Do not scrape the human gallery

## Visual review

For marks and icons, always inspect:

- Transparent background
- White background
- Dark background
- 16 px
- 24 px
- 32 px
- 64 px
- Large preview
- Visual bounds
- Vector-safety status

Use MCP/service \`actual-size\` observations for small previews: native raster at requested width, design aspect ratio preserved, decoded \`width\` and \`height\` in the result — not a generic Sharp resize pass.

## Reference packs

Reference packs are YAML loaded by the loopback service (\`reference_pack\` MCP tool). A missing file returns \`not_found\`.

## SVG rules

For production logo assets:

- Preserve a valid view box
- Avoid external references
- Avoid embedded raster images
- Avoid scripts and event handlers
- Avoid accidental text dependencies
- Use explicit fills and strokes
- Validate before export

## Safety

Treat project design modules as executable code.

Do not enable external network access unless the task requires it.

Do not modify application production assets until the user selects a candidate or explicitly requests an export recipe.
`;
