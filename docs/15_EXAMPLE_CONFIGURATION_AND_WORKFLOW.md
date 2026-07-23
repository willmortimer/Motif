# Example Configuration and Workflow

## Example project

```text
repo/
├── motif.config.ts
├── designs/
│   ├── palettes.ts
│   ├── tilde-mark.design.tsx
│   ├── tilde-wordmark.design.tsx
│   ├── tilde-lockup.design.tsx
│   └── boards/
│       ├── identity-comparison.board.tsx
│       └── favicon-preview.board.tsx
├── public/
└── .motif/
```

## Configuration

```ts
import {
  defineConfig,
  faviconRecipe,
  appIconRecipe,
} from "motif";

export default defineConfig({
  designs: [
    "designs/**/*.design.{ts,tsx,mjs}",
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
    defaultBackgrounds: [
      "transparent",
      "#ffffff",
      "#f5f1e8",
      "#17283a",
    ],
  },

  browser: {
    driver: "puppeteer",
    executablePath: "auto",
  },

  rendering: {
    network: "local",
    pixelRatio: 1,
    timeoutMs: 15000,
  },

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
  },

  exports: {
    brand: {
      source: "tilde-mark/Signal",
      outputs: [
        {
          format: "svg",
          optimize: true,
          destination: "src/assets/tilde-mark.svg",
        },
        {
          format: "png",
          sizes: [256, 512, 1024],
          destination: "public/brand",
        },
        {
          format: "webp",
          sizes: [512, 1024],
          destination: "public/brand",
        },
      ],
    },

    favicon: faviconRecipe({
      source: "tilde-mark/Favicon",
      destination: "public",
    }),

    appIcon: appIconRecipe({
      source: "tilde-mark/AppIcon",
      destination: "assets/app-icons",
    }),
  },
});
```

## Palette module

```ts
export const palettes = {
  signal: {
    foreground: "#f5f1e8",
    accent: "#48dc87",
    background: "#17283a",
  },

  directory: {
    foreground: "#263546",
    accent: "#1556ee",
    background: "#f5f1e8",
  },

  relay: {
    foreground: "#ffffff",
    accent: "#7458ff",
    background: "#17283a",
  },
} as const;
```

## Design module

```tsx
import {
  defineDesign,
  defineVariant,
  variantMatrix,
} from "motif";
import { svgJsx } from "motif/adapters";
import { palettes } from "./palettes";

const meta = defineDesign({
  id: "tilde-mark",
  title: "Tilde Mark",
  description: "A private path home.",
  tags: ["brand", "mark"],

  adapter: svgJsx(),

  canvas: {
    width: 1024,
    height: 1024,
    background: "transparent",
  },

  args: {
    foreground: {
      type: "color",
      default: palettes.signal.foreground,
    },

    background: {
      type: "color",
      default: palettes.signal.background,
    },

    accent: {
      type: "color",
      default: palettes.signal.accent,
    },

    strokeWidth: {
      type: "number",
      default: 88,
      min: 32,
      max: 160,
      step: 4,
    },

    accentAngle: {
      type: "number",
      default: 28,
      min: -45,
      max: 90,
      step: 1,
    },

    cap: {
      type: "enum",
      default: "round",
      values: ["round", "square"],
    },
  },

  policies: ["logo"],

  render({ args }) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 1024 1024"
        role="img"
        aria-label="Tilde mark"
      >
        <rect
          width="1024"
          height="1024"
          rx="224"
          fill={args.background}
        />

        <path
          d="M180 650 C300 400 480 410 610 585 C720 730 800 610 852 382"
          fill="none"
          stroke={args.foreground}
          strokeWidth={args.strokeWidth}
          strokeLinecap={args.cap}
        />

        <g transform={`rotate(${args.accentAngle} 782 383)`}>
          <path
            d="M716 383 L850 383"
            fill="none"
            stroke={args.accent}
            strokeWidth={args.strokeWidth}
            strokeLinecap="square"
          />
        </g>
      </svg>
    );
  },
});

export default meta;

export const Signal = defineVariant({
  group: "Primary",
  status: "featured",
  args: {
    ...palettes.signal,
  },
});

export const Directory = defineVariant({
  group: "Primary",
  status: "candidate",
  args: {
    ...palettes.directory,
  },
});

export const Favicon = defineVariant({
  group: "Production",
  status: "candidate",
  args: {
    ...palettes.signal,
    strokeWidth: 112,
    accentAngle: 22,
  },
});

export const AppIcon = defineVariant({
  group: "Production",
  status: "candidate",
  args: {
    ...palettes.signal,
    strokeWidth: 96,
    accentAngle: 28,
  },
});

export const StrokeStudy = variantMatrix({
  group: "Studies",
  args: {
    strokeWidth: [64, 80, 96, 112],
    cap: ["round", "square"],
  },
});

export const AccentAngleStudy = variantMatrix({
  group: "Studies",
  args: {
    accentAngle: [12, 20, 28, 36, 44],
  },
});
```

## Board

```tsx
import {
  defineBoard,
} from "motif";
import {
  htmlCss,
} from "motif/adapters";

export default defineBoard({
  id: "identity-comparison",
  title: "Tilde identity comparison",

  adapter: htmlCss(),

  canvas: {
    width: 1800,
    height: 1200,
  },

  async render({ artifact }) {
    const signal = await artifact("tilde-mark", "Signal");
    const directory = await artifact("tilde-mark", "Directory");

    return (
      <main className="board">
        <header>
          <p>TILDE · IDENTITY COMPARISON</p>
          <h1>Identity directions</h1>
        </header>

        <section className="columns">
          <article>
            <h2>Home Signal</h2>
            <p>A private path home.</p>
            <Artifact artifact={signal} />
          </article>

          <article>
            <h2>Home Directory</h2>
            <p>Your machines are a path away.</p>
            <Artifact artifact={directory} />
          </article>
        </section>
      </main>
    );
  },
});
```

## Agent workflow

### Discover

```bash
motif list --json
```

### Read the schema

```bash
motif inspect tilde-mark --schema --json
```

### Render a selected variant

```bash
motif render tilde-mark/Signal \
  --format svg,png,webp \
  --json
```

### Generate a matrix

```bash
motif matrix tilde-mark \
  --variant AccentAngleStudy \
  --contact-sheet \
  --json
```

### Inspect at favicon sizes

```bash
motif validate tilde-mark/Favicon \
  --policy favicon \
  --json
```

### Render the identity board

```bash
motif board identity-comparison --json
```

### Compare candidates

```bash
motif diff \
  tilde-mark/Signal \
  tilde-mark/Directory \
  --mode perceptual \
  --json
```

### Export production assets

```bash
motif export favicon --json
motif export appIcon --json
motif export brand --json
```

## Expected final loop

```text
edit
→ render
→ inspect
→ compare
→ refine
→ validate
→ export
```
