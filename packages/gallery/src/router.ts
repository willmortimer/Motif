/** Path helpers — URL shapes match the Preact gallery so existing links keep working. */

export function boardsPath(): string {
  return "/boards";
}

export function designPath(designId: string): string {
  return `/design/${encodeURIComponent(designId)}`;
}

export function variantPath(designId: string, variantId: string): string {
  return `/design/${encodeURIComponent(designId)}/${encodeURIComponent(variantId)}`;
}

export function renderPath(designId: string, variantId: string): string {
  return `/render/${encodeURIComponent(designId)}/${encodeURIComponent(variantId)}`;
}

export function comparePath(left: string, right: string): string {
  const params = new URLSearchParams({
    left,
    right,
  });
  return `/compare?${params.toString()}`;
}

export function boardPath(
  boardId: string,
  query: Record<string, string> = {},
): string {
  const params = new URLSearchParams(query);
  const search = params.toString();
  const base = `/board/${encodeURIComponent(boardId)}`;
  return search.length > 0 ? `${base}?${search}` : base;
}
