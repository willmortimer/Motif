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
.motif/cache/
.motif/tmp/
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
  "name": "motif-capsule",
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

/**
 * Generated AGENTS.md adapted from docs/AGENTS.md.
 * Keep command vocabulary aligned with the Motif CLI surface.
 */
export const AGENTS_MD = `# Motif Agent Instructions

Use Motif to author, render, compare, inspect, validate, and export visual artifacts in this repository.

The primary source files are ordinary project files. Generated outputs live under \`.motif/\` unless an export recipe explicitly writes to an application asset directory.

## Common commands

\`\`\`bash
motif list --json
motif inspect <design> --schema --json
motif variants <design> --json
motif render <design>/<variant> --format svg,png,webp,jpeg,avif --json
motif capture <design>/<variant> --json
motif matrix <design> --json
motif board <board> --json
motif board brand-theme --design <design> --json
motif board identity-comparison --designs <a>,<b> --json
motif diff <left> <right> --json
motif validate <design>/<variant> --json
motif export mark --selector <design>/<variant> --json
motif export favicon --selector <design>/<variant> --json
motif capture --url <storybook-iframe-url> --json
motif board safe-area --design <design> --json
motif board app-mockup --design <design> --json
motif graph --json
motif baseline update|status --json
motif diff <selector> --against-baseline --json
motif ci --json
motif mcp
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
