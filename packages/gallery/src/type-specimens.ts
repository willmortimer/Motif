import type { GalleryDesign } from "./types.ts";

const TYPE_KEYWORDS = ["wordmark", "type"] as const;

function matchesKeyword(text: string): boolean {
  const lower = text.toLowerCase();
  return TYPE_KEYWORDS.some((keyword) => lower.includes(keyword));
}

export function isTypeSpecimen(design: GalleryDesign): boolean {
  if (matchesKeyword(design.id)) {
    return true;
  }

  for (const variant of design.variants) {
    for (const tag of variant.tags ?? []) {
      if (matchesKeyword(tag)) {
        return true;
      }
    }
  }

  return false;
}