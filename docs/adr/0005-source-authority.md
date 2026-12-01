# ADR 0005 — Source authority

## Status

Accepted for Motif v0.3.

## Context

SQLite and artifact storage must not become the only copy of a brand.

## Decision

| Data | Authority |
|---|---|
| Design construction | Version-controlled TypeScript or declarative source |
| Identity definitions | Version-controlled source |
| Original reference images | Project assets kept as files |
| Generated SVG masters | Immutable artifacts, or source explicitly adopted from them |
| Render and inspection cache | SQLite plus the object store |
| Preferences and evaluations | SQLite, with exportable manifests |
| Production release | A promoted, published artifact bundle |

`defineDesign`, `defineVariant`, `defineBoard`, and the existing selectors stay compatible. `defineIdentity` relates those selectors. It does not copy their geometry.

Human editing in v0.3 is limited to exposed parameters, construction-component selection, reference placement, guides, variant creation, and annotations. A freehand path editor is out of scope.

A fresh checkout can rebuild approved designs from source without the SQLite file.

## Consequences

Adoption writes a design module. It does not overwrite an approved design unless the caller passes an explicit promotion.
