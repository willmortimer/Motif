import type { DesignsResponse } from "./types.ts";

export async function fetchDesigns(): Promise<DesignsResponse> {
  const response = await fetch("/api/designs");
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Failed to load designs (${response.status})`);
  }
  return response.json() as Promise<DesignsResponse>;
}

export function renderSvgUrl(designId: string, variantId: string): string {
  const encodedDesign = encodeURIComponent(designId);
  const encodedVariant = encodeURIComponent(variantId);
  return `/api/render/${encodedDesign}/${encodedVariant}.svg`;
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
