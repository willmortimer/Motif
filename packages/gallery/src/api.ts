import type { DesignsResponse } from "./types.ts";

export async function fetchDesigns(): Promise<DesignsResponse> {
  const response = await fetch("/api/designs");
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Failed to load designs (${response.status})`);
  }
  return response.json() as Promise<DesignsResponse>;
}

/** Set true when the render middleware accepts arg query parameters. */
export const RENDER_SUPPORTS_ARG_QUERY = false;

export function renderSvgUrl(
  designId: string,
  variantId: string,
  args?: Readonly<Record<string, string | number>>,
): string {
  const encodedDesign = encodeURIComponent(designId);
  const encodedVariant = encodeURIComponent(variantId);
  const base = `/api/render/${encodedDesign}/${encodedVariant}.svg`;
  if (!RENDER_SUPPORTS_ARG_QUERY || args === undefined) {
    return base;
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(args)) {
    params.set(key, String(value));
  }
  const search = params.toString();
  return search.length > 0 ? `${base}?${search}` : base;
}

export function boardSvgUrl(
  boardId: string,
  query: Record<string, string> = {},
): string {
  const params = new URLSearchParams(query);
  const search = params.toString();
  const base = `/api/board/${encodeURIComponent(boardId)}.svg`;
  return search.length > 0 ? `${base}?${search}` : base;
}

export function buildSelector(designId: string, variantId: string): string {
  return `${designId}/${variantId}`;
}

export function parseSelector(selector: string): {
  designId: string;
  variantId: string;
} {
  const slashIndex = selector.indexOf("/");
  if (slashIndex === -1) {
    throw new Error(`Invalid selector: ${selector}`);
  }
  return {
    designId: selector.slice(0, slashIndex),
    variantId: selector.slice(slashIndex + 1),
  };
}
