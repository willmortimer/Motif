import { parseSelector } from "./api.ts";
import type { GalleryDesign, GalleryFont, GalleryIdentity } from "./types.ts";

export interface DesignTypeSpecimen {
  readonly kind: "design";
  readonly designId: string;
  readonly variantId: string;
  readonly title: string;
  readonly identityId: string;
  readonly role: string;
}

export interface FontTypeSpecimen {
  readonly kind: "font";
  readonly family: string;
  readonly source: string;
}

export type TypeSpecimen = DesignTypeSpecimen | FontTypeSpecimen;

function resolveDesignSpecimen(
  designs: readonly GalleryDesign[],
  identityId: string,
  role: string,
  selector: string,
): DesignTypeSpecimen | undefined {
  try {
    const { designId, variantId } = parseSelector(selector);
    const design = designs.find((entry) => entry.id === designId);
    if (!design) {
      return undefined;
    }

    const variant = design.variants.find((entry) => entry.id === variantId);
    if (!variant) {
      return undefined;
    }

    return {
      kind: "design",
      designId,
      variantId,
      title: design.title,
      identityId,
      role,
    };
  } catch {
    return undefined;
  }
}

/**
 * Typography specimens come from identity wordmark selectors and registered
 * project fonts — not from design id or tag substring heuristics.
 */
export function listTypeSpecimens(
  identities: readonly GalleryIdentity[],
  designs: readonly GalleryDesign[],
  fonts: readonly GalleryFont[],
): readonly TypeSpecimen[] {
  const specimens: TypeSpecimen[] = [];
  const seen = new Set<string>();

  for (const identity of identities) {
    for (const [role, selector] of Object.entries(identity.wordmarks)) {
      const key = selector.trim();
      if (key.length === 0 || seen.has(key)) {
        continue;
      }

      const specimen = resolveDesignSpecimen(designs, identity.id, role, key);
      if (specimen) {
        seen.add(key);
        specimens.push(specimen);
      }
    }
  }

  for (const font of fonts) {
    specimens.push({
      kind: "font",
      family: font.family,
      source: font.source,
    });
  }

  return specimens.sort((left, right) => {
    if (left.kind !== right.kind) {
      return left.kind === "design" ? -1 : 1;
    }
    if (left.kind === "font" && right.kind === "font") {
      return left.family.localeCompare(right.family);
    }
    if (left.kind === "design" && right.kind === "design") {
      return `${left.identityId}:${left.role}`.localeCompare(
        `${right.identityId}:${right.role}`,
      );
    }
    return 0;
  });
}
