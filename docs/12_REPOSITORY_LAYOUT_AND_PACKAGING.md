# Repository Layout and Packaging

## User repository layouts

### Integrated mode

Best for existing JavaScript and TypeScript repositories.

```text
repo/
├── package.json
├── motif.config.ts
├── designs/
│   ├── tilde-mark.design.tsx
│   ├── palettes.ts
│   ├── shared/
│   └── boards/
│       └── identity-comparison.board.tsx
├── public/
└── .motif/
    ├── cache/
    ├── output/
    ├── screenshots/
    └── tmp/
```

Install:

```bash
pnpm add -D motif
pnpm motif init
pnpm motif dev
```

### Capsule mode

Best for Rust, Python, Swift, Go, and repositories that should not add JavaScript dependencies at the root.

```text
repo/
├── motif/
│   ├── package.json
│   ├── pnpm-lock.yaml
│   ├── motif.config.ts
│   ├── designs/
│   ├── boards/
│   └── AGENTS.md
├── src/
├── Cargo.toml
└── .motif/
```

Run:

```bash
pnpm --dir motif install
pnpm --dir motif motif dev
```

### Monorepo mode

```text
repo/
├── packages/
│   ├── brand/
│   │   └── designs/
│   └── ui/
├── apps/
│   ├── web/
│   └── desktop/
├── motif.config.ts
└── .motif/
```

## Configuration example

```ts
import { defineConfig } from "motif";

export default defineConfig({
  designs: [
    "designs/**/*.design.{ts,tsx,js,mjs}",
    "designs/**/*.svg",
  ],

  boards: [
    "designs/boards/**/*.board.{ts,tsx}",
  ],

  assets: [
    "designs/assets",
    "public",
  ],

  fonts: [
    {
      family: "Inter",
      source: "designs/fonts/Inter-Variable.woff2",
    },
  ],

  gallery: {
    host: "127.0.0.1",
    port: 4178,
    open: true,
  },

  browser: {
    driver: "puppeteer",
    executablePath: "auto",
  },

  network: "local",

  cache: {
    directory: ".motif/cache",
  },
});
```

## Generated files

`motif init` should generate:

```text
motif.config.ts
designs/example.design.tsx
designs/boards/example.board.tsx
AGENTS.md
```

In capsule mode:

```text
motif/package.json
motif/pnpm-lock.yaml
motif/motif.config.ts
motif/designs/
motif/boards/
motif/AGENTS.md
```

## Git ignore guidance

Recommended:

```gitignore
.motif/cache/
.motif/tmp/
```

Project choice:

```gitignore
.motif/output/
.motif/screenshots/
```

Some teams will commit final outputs and identity boards.

The tool should not force one policy.

## Motif source repository

Suggested development monorepo:

```text
motif/
├── packages/
│   ├── core/
│   ├── service/
│   ├── cli/
│   ├── project/
│   ├── vite-plugin/
│   ├── gallery/
│   ├── renderer/
│   ├── browser-driver/
│   ├── exporter/
│   ├── inspector/
│   ├── cache/
│   ├── adapter-svg/
│   ├── adapter-svgjs/
│   ├── adapter-paper/
│   ├── adapter-satori/
│   ├── adapter-p5/
│   ├── adapter-three/
│   ├── adapter-storybook/
│   ├── adapter-react/
│   ├── adapter-vue/
│   ├── adapter-svelte/
│   ├── adapter-solid/
│   ├── mcp/
│   └── editor-bundle/
├── examples/
│   ├── brand-identity/
│   ├── raw-svg/
│   ├── adapters-vector/
│   ├── adapters-generative/
│   ├── adapters-storybook/
│   ├── adapters-framework/
│   ├── generative-mark/
│   ├── showcase/
│   ├── p5-generative/
│   ├── paper-geometry/
│   ├── three-effects/
│   └── storybook-import/
├── apps/
│   └── docs/
├── pnpm-workspace.yaml
└── package.json
```

## Publication strategy

Do not publish every internal boundary immediately.

v0.1 install UX (see [18_V0_1_SPRINT.md](18_V0_1_SPRINT.md)):

```bash
pnpm add -D motif    # or npm i -D motif / local `pnpm pack` tarball
pnpm motif init
pnpm motif dev
```

Until the package is on a registry, prefer workspace link or `pnpm pack` into a temp project for smoke tests. **Do not require npm publish to prove installability.**

Initial public packages:

```text
motif
@motif/adapter-paper
@motif/adapter-p5
@motif/adapter-three
```

The default `motif` package should expose the CLI bin, config helpers, and core adapters so a host repo can `pnpm add -D motif` and run the identity loop without optional graphics engines.

Potential later public packages:

```text
@motif/core
@motif/adapter-api
@motif/browser-driver
@motif/exporter
```

Publish boundaries only when external consumers need them.

## Main package exports

Potential package exports:

```json
{
  "exports": {
    ".": "./dist/index.js",
    "./config": "./dist/config.js",
    "./adapters": "./dist/adapters.js",
    "./cli": "./dist/cli.js",
    "./package.json": "./package.json"
  }
}
```

## Binary

```json
{
  "bin": {
    "motif": "./dist/cli.js"
  }
}
```

## Runtime dependencies

Keep the default package focused.

Core dependencies may include:

- Vite
- Preact
- Schema validation
- CLI parser
- File globbing
- Hashing
- resvg
- Sharp
- Puppeteer Core

Heavy graphics libraries should live in optional adapter packages.

## Browser installation

Because Puppeteer Core does not bundle a browser, `motif doctor` should report:

- Discovered browsers
- Selected executable
- Version
- CDP compatibility
- Recommended configuration

A future command may install a compatible browser explicitly:

```bash
motif browser install
```

This must be opt-in.

## Versioning

The project should use semantic versioning.

Stability layers:

- CLI JSON schema
- Design module schema
- Adapter contract
- Normalized artifact schema
- Export manifest
- Cache format

Cache format can change more freely than public JSON.

## Example projects

Every important adapter should have a complete example.

Examples should demonstrate:

- Authoring
- Variants
- Gallery
- Capture
- Validation
- Export
- Agent commands

## Documentation generated into user repos

`AGENTS.md` should be generated.

An optional `designs/README.md` can explain project-specific conventions:

- Chosen palettes
- Font sources
- Naming
- Final assets
- Status conventions
- Export destinations

## Package-manager independence

The project should document commands for:

```text
pnpm
npm
yarn
bun
```

The implementation may optimize its own repository for pnpm without coupling user projects to it.
