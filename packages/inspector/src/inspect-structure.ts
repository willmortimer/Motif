import type { Element } from "@xmldom/xmldom";

import {
  inspectDocument,
  parseSvg,
  resolveViewport,
  type SvgDocument,
} from "@motif/svg-document";

import type {
  HoleInspection,
  PaintInspection,
  ResolvedPaint,
  StructuralInspection,
} from "./types.ts";

interface PaintContext {
  fill: string;
  stroke: string;
  fillRule: string;
  fillOpacity: string;
  strokeOpacity: string;
}

const DEFAULT_PAINT: PaintContext = {
  fill: "#000000",
  stroke: "none",
  fillRule: "nonzero",
  fillOpacity: "1",
  strokeOpacity: "1",
};

function localName(el: Element): string {
  return (el.localName ?? el.nodeName).toLowerCase();
}

function describePath(stack: Element[]): string {
  return stack
    .map((el) => {
      const name = localName(el);
      const id = el.getAttribute("id");
      return id ? `${name}#${id}` : name;
    })
    .join(" > ");
}

function readStyleMap(style: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!style) return map;
  for (const part of style.split(";")) {
    const idx = part.indexOf(":");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim().toLowerCase();
    const value = part.slice(idx + 1).trim();
    if (key.length > 0 && value.length > 0) {
      map.set(key, value);
    }
  }
  return map;
}

function resolvePaint(el: Element, parent: PaintContext): {
  paint: ResolvedPaint;
  next: PaintContext;
} {
  const style = readStyleMap(el.getAttribute("style"));
  const ownFill = el.getAttribute("fill") ?? style.get("fill");
  const ownStroke = el.getAttribute("stroke") ?? style.get("stroke");
  const ownFillRule =
    el.getAttribute("fill-rule") ??
    el.getAttribute("fillRule") ??
    style.get("fill-rule");
  const ownFillOpacity =
    el.getAttribute("fill-opacity") ?? style.get("fill-opacity");
  const ownStrokeOpacity =
    el.getAttribute("stroke-opacity") ?? style.get("stroke-opacity");

  const fill = ownFill ?? parent.fill;
  const stroke = ownStroke ?? parent.stroke;
  const fillRule = ownFillRule ?? parent.fillRule;
  const fillOpacity = ownFillOpacity ?? parent.fillOpacity;
  const strokeOpacity = ownStrokeOpacity ?? parent.strokeOpacity;

  return {
    paint: {
      fill,
      stroke,
      fillRule,
      fillOpacity,
      strokeOpacity,
      inherited: {
        fill: ownFill === undefined,
        stroke: ownStroke === undefined,
        fillRule: ownFillRule === undefined,
      },
    },
    next: { fill, stroke, fillRule, fillOpacity, strokeOpacity },
  };
}

function countSubpaths(d: string): number {
  const matches = d.match(/[Mm]/g);
  return matches?.length ?? 0;
}

function hasExternalHref(root: Element): boolean {
  let found = false;
  const walk = (el: Element): void => {
    if (found) return;
    const attrs = el.attributes;
    if (attrs) {
      for (let i = 0; i < attrs.length; i++) {
        const attr = attrs.item(i);
        if (!attr) continue;
        const name = attr.name.toLowerCase();
        if (name === "href" || name === "xlink:href" || name.endsWith(":href")) {
          const value = attr.value.trim().toLowerCase();
          if (
            value.startsWith("http://") ||
            value.startsWith("https://") ||
            value.startsWith("file:")
          ) {
            found = true;
            return;
          }
        }
      }
    }
    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        walk(child as Element);
      }
    }
  };
  walk(root);
  return found;
}

function hasScripts(root: Element): boolean {
  let found = false;
  const walk = (el: Element): void => {
    if (found) return;
    if (localName(el) === "script") {
      found = true;
      return;
    }
    const attrs = el.attributes;
    if (attrs) {
      for (let i = 0; i < attrs.length; i++) {
        const attr = attrs.item(i);
        if (attr && /^on/i.test(attr.name)) {
          found = true;
          return;
        }
      }
    }
    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        walk(child as Element);
      }
    }
  };
  walk(root);
  return found;
}

/**
 * Structural inspection on top of `@motif/svg-document` (no second XML parser).
 */
export function inspectStructure(svg: string): StructuralInspection {
  const doc: SvgDocument = parseSvg(svg);
  const root = doc.dom.documentElement;
  if (!root) {
    throw new Error("inspectStructure: document has no root");
  }

  const census = inspectDocument(doc);
  const viewport = resolveViewport(root);

  const idCounts = new Map<string, number>();
  for (const id of census.resourceIds) {
    idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  }
  const duplicateIds = [...idCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([id]) => id)
    .sort((a, b) => a.localeCompare(b));

  const inheritedPaint: PaintInspection[] = [];
  const holes: HoleInspection[] = [];

  const visit = (el: Element, stack: Element[], paintCtx: PaintContext): void => {
    const path = describePath([...stack, el]);
    const { paint, next } = resolvePaint(el, paintCtx);
    const id = el.getAttribute("id") ?? undefined;
    const tag = localName(el);

    const isShape =
      tag === "path" ||
      tag === "rect" ||
      tag === "circle" ||
      tag === "ellipse" ||
      tag === "polygon" ||
      tag === "polyline" ||
      tag === "line" ||
      tag === "g" ||
      tag === "use" ||
      tag === "text";

    if (isShape) {
      const entry: PaintInspection = {
        path,
        tag,
        paint,
      };
      if (id !== undefined) {
        entry.id = id;
      }
      inheritedPaint.push(entry);
    }

    if (tag === "path") {
      const d = el.getAttribute("d") ?? "";
      const rule = paint.fillRule.toLowerCase();
      if (rule === "evenodd" && countSubpaths(d) >= 2) {
        const hole: HoleInspection = {
          path,
          kind: "evenodd-subpaths",
          detail: `evenodd path with ${countSubpaths(d)} subpaths`,
        };
        if (id !== undefined) hole.id = id;
        holes.push(hole);
      }
      if (paint.fill === "none" || paint.fillOpacity === "0") {
        const hole: HoleInspection = {
          path,
          kind: "fill-none",
          detail: "path paint is none / opacity 0 (negative space)",
        };
        if (id !== undefined) hole.id = id;
        holes.push(hole);
      }
    }

    if (tag === "clippath" || tag === "mask") {
      const hole: HoleInspection = {
        path,
        kind: "clip-path",
        detail: `${tag} resource may punch holes in referencing shapes`,
      };
      if (id !== undefined) hole.id = id;
      holes.push(hole);
    }

    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        visit(child as Element, [...stack, el], next);
      }
    }
  };

  visit(root, [], DEFAULT_PAINT);

  const result: StructuralInspection = {
    width: viewport.width,
    height: viewport.height,
    elementCount: census.elementCount,
    elementCounts: census.elementCounts,
    ids: [...census.resourceIds],
    duplicateIds,
    inheritedPaint,
    holes,
    hasScripts: hasScripts(root),
    hasExternalHref: hasExternalHref(root),
  };
  if (viewport.viewBox !== undefined) {
    result.viewBox = viewport.viewBox;
  }
  return result;
}
