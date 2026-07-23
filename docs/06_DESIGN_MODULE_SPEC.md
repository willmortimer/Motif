# Design Module Specification

## Goals

The native module format should be:

- Agent friendly
- Human readable
- Typed
- Serializable where possible
- Similar enough to Storybook CSF to ease future compatibility
- Usable from TypeScript, JavaScript, TSX, JSX, and MJS
- Independent of one rendering library

## Default export

A design module uses a default metadata export and named variant exports.

```tsx
const meta = defineDesign({
  id: "tilde-mark",
  title: "Tilde Mark",
  adapter: svgJsx(),
  canvas: {
    width: 1024,
    height: 1024,
  },
  args: {},
  render() {
    return <svg />;
  },
});

export default meta;
```

## Named variants

```ts
export const Signal = defineVariant({
  title: "Signal",
  group: "Primary",
  tags: ["dark", "green"],
  status: "candidate",
  args: {
    background: "#17283a",
    accent: "#48dc87",
  },
});
```

## Generated matrices

```ts
export const StrokeStudy = variantMatrix({
  group: "Stroke study",
  args: {
    strokeWidth: [48, 64, 80, 96, 112, 128],
    cap: ["round", "square"],
  },
  filter(args) {
    return !(args.strokeWidth < 64 && args.cap === "square");
  },
});
```

## Design metadata

```ts
export interface DesignDefinition<TArgs> {
  id: string;
  title: string;
  description?: string;
  tags?: string[];

  adapter: AdapterReference;

  canvas: {
    width: number;
    height: number;
    viewBox?: [number, number, number, number];
    pixelRatio?: number;
    background?: string | "transparent";
  };

  args: Record<string, ArgDefinition>;

  policies?: string[];

  render(context: RenderContext<TArgs>): unknown;
}
```

## Serializable argument schema

The public schema must remain JSON compatible.

```ts
export type ArgDefinition =
  | {
      type: "number";
      default: number;
      min?: number;
      max?: number;
      step?: number;
    }
  | {
      type: "string";
      default: string;
      pattern?: string;
    }
  | {
      type: "boolean";
      default: boolean;
    }
  | {
      type: "enum";
      default: string;
      values: readonly string[];
    }
  | {
      type: "color";
      default: string;
    }
  | {
      type: "asset";
      default?: string;
      accept?: readonly string[];
    }
  | {
      type: "font";
      default: string;
      values?: readonly string[];
    }
  | {
      type: "point";
      default: {
        x: number;
        y: number;
      };
    };
```

A future version can add:

- Curves
- Gradients
- Matrices
- Vectors
- Asset arrays
- Structured objects

These should still be representable as JSON.

## Render context

```ts
export interface RenderContext<TArgs> {
  args: Readonly<TArgs>;

  canvas: {
    width: number;
    height: number;
    pixelRatio: number;
  };

  seed: number;
  time: number;
  frame: number;
  fps: number;

  random(): number;

  asset(path: string): ResolvedAsset;

  fonts: FontRegistry;

  signal: AbortSignal;
}
```

## Render request

```ts
export interface RenderRequest {
  designId: string;
  variantId?: string;

  args?: Record<string, unknown>;

  width?: number;
  height?: number;
  pixelRatio?: number;

  seed?: number;
  time?: number;
  frame?: number;
  fps?: number;

  background?: string | "transparent";

  network?: "deny" | "local" | "allow";
}
```

## Variant resolution

Resolution order:

```text
design defaults
→ named variant args
→ matrix-generated args
→ command-line overrides
→ runtime defaults
```

The resolved variant should receive a stable generated ID.

Example:

```text
StrokeStudy/strokeWidth-96_cap-round
```

Generated IDs must remain:

- Deterministic
- URL safe
- File-system safe
- Human readable where practical

## Variant status

Recommended statuses:

```text
exploratory
candidate
featured
rejected
final
```

Status is metadata, not an access-control system.

The gallery can use status for filtering and presentation.

## Variant inheritance

A later version may support:

```ts
export const Connected = defineVariant({
  extends: Signal,
  args: {
    label: "Connected",
  },
});
```

Inheritance should resolve to a flat final variant before rendering.

## Procedural variants

Procedural variation must be seeded.

```ts
export const OrganicStudy = defineProceduralVariants({
  count: 64,
  seed: 1000,
  create(index, random) {
    return {
      id: `organic-${index}`,
      args: {
        bend: random.range(0.2, 0.8),
        taper: random.range(0.1, 0.4),
      },
    };
  },
});
```

The same variant ID must regenerate the same geometry.

## Boards

A board definition is separate from a design. Boards are presentation and comparison artifacts — including **brand theme sheets** in the Tilde BrandLab sense (mark preview, named palette swatches, monochrome fallback, size ladder, optional lockup) fed by design palette roles and display names. Motif is not a host CSS theme compiler; those sheets are boards, not codegen for app tokens.

```tsx
export default defineBoard({
  id: "identity-comparison",
  title: "Tilde identity comparison",

  canvas: {
    width: 1800,
    height: 1200,
  },

  adapter: htmlCss(),

  async render({ artifact }) {
    const signal = await artifact("home-signal", "Primary");
    const directory = await artifact("home-directory", "Primary");

    return (
      <IdentityComparison
        signal={signal}
        directory={directory}
      />
    );
  },
});
```

Brand theme sheet (conceptual):

```tsx
export default defineBoard({
  id: "brand-theme",
  title: "Home Signal theme sheet",

  canvas: {
    width: 1920,
    height: 1080,
  },

  adapter: svgJsx(),

  async render({ artifact }) {
    // Compose mark, named swatches, monochrome, size ladder, lockup
    // from design palette roles + display names — not host CSS vars.
    return <BrandThemeSheet source={await artifact("home-signal")} />;
  },
});
```

## Board context

```ts
export interface BoardContext {
  artifact(
    designId: string,
    variantId?: string,
    request?: Partial<RenderRequest>,
  ): Promise<RenderedArtifact>;

  asset(path: string): ResolvedAsset;

  fonts: FontRegistry;

  signal: AbortSignal;
}
```

## Export recipes

```ts
export default defineConfig({
  exports: {
    brand: {
      formats: [
        {
          format: "svg",
          optimize: true,
        },
        {
          format: "png",
          sizes: [256, 512, 1024],
        },
        {
          format: "webp",
          sizes: [512, 1024],
        },
      ],
    },

    favicon: {
      recipe: "favicon",
      source: "tilde-mark/Favicon",
      outputs: {
        svg: true,
        ico: [16, 32, 48],
        png: [16, 32, 180, 192, 512],
      },
    },

    appIcon: {
      recipe: "app-icon",
      source: "tilde-mark/AppIcon",
    },
  },
});
```

## Policies

```ts
export default defineConfig({
  policies: {
    logo: {
      requireVector: true,
      prohibitExternalReferences: true,
      prohibitEmbeddedRaster: true,
      prohibitAnimation: true,
    },

    favicon: {
      requireSquareCanvas: true,
      previewSizes: [16, 24, 32, 48],
    },

    board: {
      requireVector: false,
      allowEmbeddedRaster: true,
    },
  },
});
```

## Raw SVG discovery

A raw SVG file can be treated as a zero-code design.

```text
designs/logo.svg
```

Optional metadata can live in:

```text
designs/logo.motif.json
```

or:

```text
designs/logo.design.ts
```

## Storybook similarity

The module shape intentionally resembles CSF:

- Default metadata export
- Named variants
- Args
- Render function
- Decorator-like future hooks

Motif should not require Storybook to interpret its native modules.

## Error behavior

A design error should include:

- Design ID
- Variant ID
- Source file
- Adapter
- Render stage
- Original error
- Suggested remediation when known

Machine mode example:

```json
{
  "ok": false,
  "error": {
    "code": "DESIGN_RENDER_FAILED",
    "designId": "tilde-mark",
    "variantId": "Signal",
    "adapter": "svg-jsx",
    "stage": "evaluate",
    "message": "strokeWidth must be a finite number"
  }
}
```

## Versioning

The module schema should expose a format version once external adapters exist.

```ts
export default defineDesign({
  schemaVersion: 1,
  // ...
});
```

The core should reject unsupported future versions clearly rather than guessing.
