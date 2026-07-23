# Generative mark lab (Motif pattern)

Live generative “logo lab” UIs (seed scrubbers, geometry sliders, color pickers, animation loops) are **host tools**. Motif’s job is the agent-first loop: authored designs → curated variants → gallery/boards → CLI render/export.

This example shows the Motif-native equivalent of that *feature set* — not a clone of any host product’s mark. A host can drop its internal explorer by authoring Motif designs with the same knobs.

## Feature set → Motif

| Lab UI | Motif |
|--------|--------|
| Seed / regenerate | Variant `seed` + `ctx.random`; new exploratory variants or matrix |
| Geometry knobs | `args` (`divisions`, `tilt`, `depthFade`, `nodeSize`) |
| Glow / pulse / speed | `args` + bake with variant `time` (static export: `motion: false`) |
| Color pickers | `args` (`signal`, `highlight`, `ground`) → boards pick these up |
| Reset | Featured / default variant in source |
| Download PNG | `motif render … --format png` / `motif export mark` |
| Living canvas | Optional host UI; Motif reviews frozen frames |

## Designs

| Id | Adapter | Role |
|----|---------|------|
| `scaffold-mark` | `svg-string` | Brand / boards / export |
| `scaffold-lab` | `canvas-2d` | Exploratory raster still |

Shared module: `designs/scaffold-system.ts`.

## Commands

```bash
pnpm install
pnpm --filter @motif/example-generative-mark test

pnpm motif list --json --root examples/generative-mark
pnpm motif render scaffold-mark/primary --format svg,png --json --root examples/generative-mark
pnpm motif render scaffold-mark/awake --format svg --json --root examples/generative-mark
pnpm motif render scaffold-lab/default --format png --json --root examples/generative-mark
pnpm motif board brand-theme --design scaffold-mark --json --root examples/generative-mark
pnpm motif matrix scaffold-mark --json --root examples/generative-mark

mise run view generative-mark
```
