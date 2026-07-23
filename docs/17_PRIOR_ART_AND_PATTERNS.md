# Prior Art and Patterns

Motif generalizes patterns from four prior products. None of those products *is* Motif. Together they are incomplete angles on the same problem: **edit code-authored visual sources → render variants → compare → promote**.

This document is public doctrine. Deeper private notes may exist under `docs/internal/` in a local checkout; that folder is **gitignored** and is not part of the product contract.

---

## Sources (roles only)

| Source | Motif-relevant core | Role for Motif |
|---|---|---|
| **Tilde BrandLab** | Concepts, `drawMark`, asset-family renderers, SVG boards, thin gallery | **Primary prototype** of design module + recipe + board loop |
| **Lattice** | Shared geometry → multi-scale export; token themes; logo lab | **Discipline** — geometry SSoT, scale honesty, token care |
| **Portfolio Plate Lab** | Fixed artboard, manifests, capture hooks; lab without Three.js | **Gallery-without-engine** + artboard / capture contract |
| **open-seat** | Orthogonal brand × mode × accent; icon-mark contact sheets | **Theme axes** and variant contact-sheet shape (not a Motif CSS compiler) |

---

## Shared mental model

```text
                    ┌─────────────────────┐
                    │  Design / Concept    │  geometry + args + variants
                    │  (one module)        │
                    └──────────┬──────────┘
                               │
              ┌────────────────┼────────────────┐
              ▼                ▼                ▼
        Asset recipes     Boards/sheets    Themes/contexts
        (mark, icon,      (compare,        (gallery preview;
         lockup, …)        ladder, …)       host CSS later)
              │                │                │
              └────────────────┼────────────────┘
                               ▼
                    Gallery / CLI / capture
                    (inspect, hash, export)
                               │
                               ▼
                    Host product (optional)
```

Motif owns the middle and the bottom tooling — not any one host product.

---

## Lift / harden / leave

### Lift (almost as-is)

- Concept + draw function + named variants + manifest → `defineDesign` + variants + inspect index
- Asset-family renderers (mark / app-icon / lockup / sheet) as **recipes and boards**, not baked into mark geometry
- **Board-as-artifact** comparison (exportable SVG / composition) before interactive split viewers
- Review checklist on sheets: mark, named swatches, monochrome, size ladder, lockup
- Lab ↔ host boundary: never write production asset catalogs until an explicit export recipe
- Fixed artboard (layout px ≠ output px) with explicit canvas + export DPR
- Gallery without requiring a heavy consumer engine (Three.js, SwiftUI shell, etc.)
- Capture automation hook on the gallery page (generalize Plate Lab’s `__plateLab` → `window.__motif`)
- Shared geometry, many emitters; scale honesty at the recipe layer
- Variant arrays → contact sheets
- Seeded determinism for procedural work
- Screenshot / export run provenance (`latest` + dated runs)

### Harden (Motif must be stronger)

- Adapter registry (SVG string, JSX, HTML, canvas, optional engines)
- Agent CLI with `--json` stdout and structured inspect / render / diff / validate
- Content hashing and cache provenance
- Single token / palette source — or explicit lab-only packs (no silent drift)
- Owned Vite gallery with stable `/render` routes (not static HTML-only or dual-origin labs)
- Vector path via resvg; pinned browser capture when DOM/CSS/WebGL matter
- One typed module per design; no pasted baked paths into host apps

### Leave behind (product-specific)

- Host shells (Three.js printer, Swift DesignSystem/xcassets install, Tauri tray, Next env-only brand selection)
- Treating resource icon sets as the brand system
- Shipping Motif as every app’s YAML→CSS theme compiler

---

## How Motif abstractions map

### Design module

Stable `id`, canvas (prefer **1024** for marks), serializable `args`, `render`. Variants are data (colorways and structural forks). Geometry commentary stays next to path math.

### Recipes ≠ designs

`mark`, `app-icon` (inset without baked platform masks), lockup, favicon/tray policies change **scale and chrome**, not a second geometry.

### Boards

Exportable comparison and presentation artifacts first; interactive gallery second. Identity comparison, contact sheet, and **brand theme sheets** (Tilde-style concept pages) are first-class board templates.

### Themes / visual contexts (v0.1 boundary)

- **In v0.1:** gallery visual contexts (transparent / light / dark / custom) plus **brand theme boards** driven by design palette roles and display names.
- **Deferred:** host CSS theme packs with orthogonal scheme × mode × accent axes, YAML `extends`, and codegen. Those patterns inform Motif later; Motif is not a theme compiler in v0.1.

### Gallery host

Owned Vite + Preact. No dependency on host SSG / Three / Swift. Stable artboard and `/render` routes for capture. Machine API for list/select (`window.__motif`).

### Agent surface

`--json` stdout, diagnostics on stderr, exit codes. Inspect schema, hashes, paths. Loop: edit source → render → board → validate → export recipe.

---

## Example priority informed by prior art

1. Port Tilde BrandLab identities → `examples/brand-identity/` (marks + brand theme + identity comparison boards)
2. Lattice-style shared geometry with scale-honest recipes (favicon / app-icon / tray)
3. Optional later: theme-pack demos and Portfolio-style document plates **without** requiring Three.js

---

## One-line doctrine

> **Tilde teaches the lab shape; Lattice teaches honesty across scale and tokens; Portfolio teaches gallery-without-engine and capture; open-seat teaches orthogonal theme axes. Motif is the agent-native harness that generalizes all four without inheriting any host product.**
