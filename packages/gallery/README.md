# Motif Gallery

Human-review gallery for Motif projects (React 19). Served by `@motif/vite-plugin` during `motif dev` or via `createGalleryServer`.

## Routes

| Route | Description |
| --- | --- |
| `/` | Project overview — list of designs |
| `/design/:designId` | Variant grid for one design (status/tag filters) |
| `/design/:designId/:variantId` | Variant detail with metadata (`variantId` may contain `/`) |
| `/render/:designId/:variantId` | Minimal render surface for screenshots |
| `/compare?left=:selector&right=:selector` | Side-by-side SVG compare (`selector` = `designId/variantId`) |
| `/boards` | Boards index |
| `/board/:boardId` | Board preview (`brand-theme`, `contact-sheet`, `identity-comparison`, or project boards) |

URL shapes are unchanged from the Preact gallery. Host Vue / Svelte / Solid / React designs stay in isolated frames (API SVG), not in the Motif shell React tree.

### Compare

```
/compare?left=hello/Primary&right=hello/muted
```

Renders both variants from `/api/render/...svg`.

### Boards

Built-in boards accept query parameters:

```
/board/brand-theme?design=hello
/board/contact-sheet?design=hello
/board/identity-comparison?designs=hello,icon
```

Project boards (from `designs/boards/`) render without extra query params:

```
/board/theme
```

## API (dev server)

| Endpoint | Description |
| --- | --- |
| `GET /api/designs` | Project manifest with variant tags and status |
| `GET /api/render/:designId/:variantId.svg` | Rendered variant SVG |
| `GET /api/board/:boardId.svg` | Composed board SVG (`?design=`, `?designs=`) |

Design file changes under `designs/` invalidate the project cache and emit a Vite HMR event (`motif:designs-changed`) so the gallery reloads fresh data via TanStack Query.

## Automation bridge

```ts
window.__motif = {
  list(): Promise<GalleryItem[]>;
  select(selector: string): Promise<void>;
  compare(left: string, right: string): Promise<void>;
  current(): GalleryItem | null;
};
```

Selectors use `designId/variantId` (for example `hello/Primary`).
