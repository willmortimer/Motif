# v0.1 Sprint Checklist

Living checklist for the first **installable** Motif release. Update status as slices land.

## Definition of done

In an empty folder:

```bash
pnpm add -D motif          # or local tarball / workspace link
pnpm motif init
pnpm motif dev
pnpm motif list --json
pnpm motif render <design>/<variant> --format svg,png --json
pnpm motif board brand-theme --json
pnpm motif board identity-comparison --json
pnpm motif validate --json
pnpm motif export mark --json
```

Acceptance demo:

1. Local install of `motif` (tarball or link — **no npm publish required** for this sprint)
2. `motif init`
3. Edit variants / palette
4. `motif dev` shows designs
5. Brand theme board produces mark + named swatches + mono + size ladder (+ lockup)
6. Identity comparison and/or contact sheet
7. Validate + export mark → `.motif/output` with JSON hashes

## Locked for this sprint

- Product / package / CLI: **Motif** / `motif`
- Paths: `motif.config.ts`, `.motif/`
- License: **MIT**
- Brand theme **boards** in scope (Tilde-style concept sheets)
- Gallery visual contexts (transparent / light / dark / custom)
- **Not** a YAML→CSS host theme compiler
- Core adapters only (raw SVG / string / JSX / mjs); heavy engines deferred
- No ICO/ICNS catalogs, MCP, cloud, or npm publish in this sprint

See [17_PRIOR_ART_AND_PATTERNS.md](17_PRIOR_ART_AND_PATTERNS.md) and [14_OPEN_QUESTIONS_AND_DECISIONS.md](14_OPEN_QUESTIONS_AND_DECISIONS.md).

---

## Sprint slices (S0–S10)

| Slice | Status | Goal |
|---|---|---|
| **S0** Docs / git foundation | done | `main`, MIT, Motif rename, prior-art + this checklist, decision locks |
| **S1** Core contracts | done | `defineDesign` / `defineVariant` / `variantMatrix` / `defineBoard` / `defineConfig`, selectors, hash |
| **S2** Project discovery | done | Load `motif.config.ts`, glob designs/boards, registry; fixture inventory |
| **S3** Adapters + render | done | Raw SVG / string / JSX / mjs → normalize + deterministic hash |
| **S4** CLI skeleton | done | Bin `motif`; `list` / `inspect` / `render`; `--json` stdout |
| **S5** Raster | done | resvg + Sharp → PNG / WebP under `.motif/output` |
| **S6** Gallery | done | Owned Vite + Preact; contexts; `/render`; `window.__motif` |
| **S7** Boards + capture | done | Contact sheet, identity comparison, **brand theme sheet**; Puppeteer capture |
| **S8** Validate + export | done | Basic policies; recipes `mark` + `app-icon` (inset, no baked mask) |
| **S9** Init + examples | done | `motif init` (+ capsule); BrandLab port in `examples/brand-identity/` |
| **S10** Pack smoke | done | Aggregate `motif` package; `pnpm pack`; empty-dir smoke (**no publish**) |

### Dependency sketch

```text
S0 → S1 → S2 ─┐
         S3 ─┴→ S4 → S5 ─┐
                    S6 ─┴→ S7 → S8 → S9 → S10
```

S2 ∥ S3 after S1; S5 ∥ S6 after S4.

---

## Out of v0.1

- Paper.js / Satori / p5 / Three / Storybook adapters
- Host CSS theme engine (YAML schemes, `extends`, token codegen)
- ICO / ICNS / full app-icon catalogs
- MCP, cloud, native desktop wrapper
- npm registry publish

---

## Relation to roadmap

[13_ROADMAP.md](13_ROADMAP.md) Phase 0 maps to **S1–S4**; Phase 1 (v0.1 complete loop) maps to **S5–S10**. This file is the executable checklist; the roadmap stays the longer horizon.
