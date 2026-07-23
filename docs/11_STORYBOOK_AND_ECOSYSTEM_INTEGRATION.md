# Storybook and Ecosystem Integration

## Storybook relationship

Motif overlaps with Storybook in presentation and story-like modules, but its purpose is different.

Storybook centers on UI component states.

Motif centers on:

- Brand artifacts
- Visual design variants
- Vector and raster normalization
- Deterministic graphics rendering
- Production exports
- Agent protocols
- Design-specific inspection
- Boards and identity sheets

Storybook should be supported without becoming the core runtime.

## Native CSF-like shape

Motif's native format intentionally uses:

- Default metadata export
- Named variant exports
- Args
- Render function
- Future decorators and loaders

This makes it structurally familiar and creates a future compatibility path.

## Storybook integration stages

### Stage 1: format familiarity

Native Motif modules resemble CSF but have no Storybook dependency.

### Stage 2: simple story adapter

Support straightforward stories:

```ts
export default {
  component: LogoLockup,
};

export const Dark = {
  args: {
    theme: "dark",
  },
};
```

Motif can render the component using configured framework support.

### Stage 3: Portable Stories

Use Storybook's portable-story mechanisms for:

- Decorators
- Globals
- Loaders
- Parameters
- Framework setup

This should be an optional adapter package.

### Stage 4: existing Storybook server

Capture stories from a running Storybook URL.

Use cases:

- Project already has Storybook
- Avoid duplicating framework configuration
- Render application chrome around identity assets
- Generate screenshots from real component states

The remote or existing-server mode should have clear trust and network policies.

## Vite projects

Motif should not load the host Vite config by default.

Optional integration can expose project aliases or plugins through explicit configuration.

Example:

```ts
export default defineConfig({
  hostIntegration: {
    mode: "explicit",
    // Optional path for docs / tooling; Motif does not auto-load host Vite config.
    viteConfig: "./vite.config.ts",
    aliases: {
      "@app": "./src",
    },
  },
});
```

Host Vite opt-in:

```ts
import { motifHostPlugin } from "@motif/vite-plugin";

export default {
  plugins: [motifHostPlugin({ root: process.cwd() })],
};
```

This should be advanced and opt-in.

## React, Vue, Svelte, Solid, and other frameworks

Framework-specific rendering belongs in adapters.

Packages:

```text
@motif/adapter-react
@motif/adapter-vue
@motif/adapter-svelte
@motif/adapter-solid
```

Authoring helpers: `defineReactDesign`, `defineVueDesign`, `defineSvelteDesign`, `defineSolidDesign`.
Motif `render()` remains synchronous — prefer SVG strings from Vue/Svelte/Solid designs (or pre-SSR at module load); React SSR via `react-dom/server` is sync.

The built-in gallery remains Preact.

## Design-token integration

Potential token sources:

- CSS custom properties
- JSON tokens
- Style Dictionary
- Tailwind
- TypeScript theme modules
- Application design-system packages

The token loader should normalize values into a serializable model.

Example:

```ts
{
  colors: {
    graphite: "#17283a",
    signalMint: "#48dc87"
  },
  typography: {
    display: {
      family: "Inter",
      weight: 700
    }
  }
}
```

## Application asset integration

Export recipes can write directly into:

- `public/`
- `src/assets/`
- Tauri resources
- Electron resources
- Xcode asset catalogs
- Android resource directories
- Documentation sites
- Package assets

Writing outside `.motif/output` should require explicit configuration.

## Tauri and Electron

Motif itself remains a localhost web tool initially.

It can support Tauri/Electron repositories through:

- Capsule mode
- Asset export recipes
- App-icon recipes
- HTML/CSS application mockups
- Direct writing to configured resource directories

A native wrapper is not necessary for the core product.

## Nix

Potential Nix integration:

- Dev shell with pinned Node and browser
- Reproducible fonts
- Deterministic resvg and Sharp dependencies
- Package export
- Flake app for `motif`
- CI environment

Motif should work without Nix.

## Monorepos

Configuration should support:

- Multiple design roots
- Package-local designs
- Shared brand package
- Root gallery
- Per-package export recipes
- Workspace-aware paths

Example:

```ts
export default defineConfig({
  designs: [
    "packages/brand/designs/**/*.design.tsx",
    "apps/*/designs/**/*.design.tsx",
  ],
});
```

## Existing SVG assets

A repository may already contain:

- Production logos
- Icon packages
- Illustrations

Motif should be able to discover and present them without requiring conversion into TSX.

## Design-system components

A design can consume existing components when explicitly configured.

Examples:

- Logo lockup component
- Button with new brand color
- Application header
- Device frame
- Typography component

This should not require starting the entire application.

## Mermaid and diagrams

Mermaid belongs as an optional adapter for:

- Architecture diagrams
- System maps
- Process diagrams
- Documentation graphics

It is outside the initial mark-focused core but fits the normalized artifact architecture.

## Vega-Lite and data graphics

Vega-Lite can support:

- Branded charts
- Visual reports
- Documentation diagrams
- Product metric cards

This broadens Motif from brand identity into reproducible project graphics without changing the core model.

## Future editor integrations

Potential integrations:

- VS Code extension
- Cursor commands
- GitHub Codespaces
- Dev Containers
- Nix shells
- MCP
- Custom agent skills
- File watchers
- Editor code lenses

The extension should call the same CLI or service API.

## Remote rendering

Potential future uses:

- Team review links
- CI artifact hosting
- Remote GPU effects
- Browser matrix rendering
- Pull-request previews

The local workflow must remain complete.

## Import and export philosophy

Import support should favor common source formats.

Export should favor standard artifacts.

Avoid creating a required proprietary binary design document.
