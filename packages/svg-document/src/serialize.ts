import type { Element, Node, ProcessingInstruction } from "@xmldom/xmldom";

import { ensureSvgXmlns } from "./parse.ts";
import type { SvgDocument } from "./types.ts";

/**
 * Preferred attribute emission order after namespace decls.
 * Documented in `types.ts`; keep in sync.
 */
const PRIORITY_ATTRS = [
  "version",
  "id",
  "width",
  "height",
  "viewBox",
  "preserveAspectRatio",
] as const;

const PRIORITY_INDEX = new Map<string, number>(
  PRIORITY_ATTRS.map((name, index) => [name, index]),
);

function isXmlnsAttr(name: string): boolean {
  return name === "xmlns" || name.startsWith("xmlns:");
}

/**
 * Sort attribute names for stable serialization.
 * Order: xmlns, other xmlns:*, priority attrs, then remaining alpha.
 */
export function compareAttributeNames(a: string, b: string): number {
  const aXmlns = isXmlnsAttr(a);
  const bXmlns = isXmlnsAttr(b);
  if (aXmlns && bXmlns) {
    if (a === "xmlns") return -1;
    if (b === "xmlns") return 1;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (aXmlns) return -1;
  if (bXmlns) return 1;

  const aPri = PRIORITY_INDEX.get(a);
  const bPri = PRIORITY_INDEX.get(b);
  if (aPri !== undefined && bPri !== undefined) {
    return aPri - bPri;
  }
  if (aPri !== undefined) return -1;
  if (bPri !== undefined) return 1;

  return a < b ? -1 : a > b ? 1 : 0;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/\r/g, "&#13;")
    .replace(/\n/g, "&#10;")
    .replace(/\t/g, "&#9;");
}

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeCdataEnd(value: string): string {
  // Avoid premature CDATA termination without introducing blank-line jitter.
  return value.replace(/]]>/g, "]]]]><![CDATA[>");
}

function serializeAttributes(el: Element): string {
  const attrs = el.attributes;
  if (!attrs || attrs.length === 0) {
    return "";
  }

  const names: string[] = [];
  for (let i = 0; i < attrs.length; i++) {
    const attr = attrs.item(i);
    if (!attr) continue;
    names.push(attr.name);
  }
  names.sort(compareAttributeNames);

  let out = "";
  for (const name of names) {
    const value = el.getAttribute(name);
    if (value === null) continue;
    out += ` ${name}="${escapeAttr(value)}"`;
  }
  return out;
}

const VOID_LIKE = new Set([
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "stop",
  "use",
  "image",
  "mpath",
  "animate",
  "animateTransform",
  "animateMotion",
  "set",
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feConvolveMatrix",
  "feDiffuseLighting",
  "feDisplacementMap",
  "feDistantLight",
  "feDropShadow",
  "feFlood",
  "feFuncA",
  "feFuncB",
  "feFuncG",
  "feFuncR",
  "feGaussianBlur",
  "feImage",
  "feMergeNode",
  "feMorphology",
  "feOffset",
  "fePointLight",
  "feSpotLight",
  "feTile",
  "feTurbulence",
]);

function localNameOf(node: Element): string {
  return (node.localName ?? node.nodeName).toLowerCase();
}

function serializeNode(node: Node): string {
  switch (node.nodeType) {
    case 1: {
      // ELEMENT_NODE
      const el = node as Element;
      const name = localNameOf(el);
      // Preserve original tag casing from nodeName when no localName (rare).
      const tag = el.localName ?? el.nodeName;
      const attrs = serializeAttributes(el);
      const children = el.childNodes;
      const hasChildren = children && children.length > 0;

      if (!hasChildren && VOID_LIKE.has(name)) {
        return `<${tag}${attrs}/>`;
      }

      let inner = "";
      if (hasChildren) {
        for (let i = 0; i < children.length; i++) {
          const child = children.item(i);
          if (child) {
            inner += serializeNode(child);
          }
        }
      }
      return `<${tag}${attrs}>${inner}</${tag}>`;
    }
    case 3: {
      // TEXT_NODE — collapse insignificant pure-whitespace between elements
      // by preserving text content as-is when non-empty after trim check
      // for mixed content; avoid inventing blank lines.
      const text = node.nodeValue ?? "";
      if (text.length === 0) {
        return "";
      }
      // Drop whitespace-only text nodes that are only newlines/spaces
      // between elements to prevent blank-line jitter.
      if (/^[\s\n\r\t]+$/.test(text)) {
        return "";
      }
      return escapeText(text);
    }
    case 4: {
      // CDATA_SECTION_NODE
      const data = node.nodeValue ?? "";
      return `<![CDATA[${escapeCdataEnd(data)}]]>`;
    }
    case 8: {
      // COMMENT_NODE — keep comments compact, no extra blank lines
      const data = (node.nodeValue ?? "").replace(/\r\n/g, "\n");
      return `<!--${data}-->`;
    }
    case 7: {
      // PROCESSING_INSTRUCTION_NODE
      const pi = node as ProcessingInstruction;
      return `<?${pi.target} ${pi.data}?>`;
    }
    default:
      return "";
  }
}

/**
 * Serialize an `SvgDocument` to a stable SVG string.
 *
 * Guarantees:
 * - Root `xmlns="http://www.w3.org/2000/svg"` is present
 * - Attributes emitted in the deterministic order documented in `types.ts`
 * - No blank-line jitter (whitespace-only text nodes between elements omitted)
 * - Single trailing newline
 */
export function serializeSvg(doc: SvgDocument): string {
  ensureSvgXmlns(doc);
  const root = doc.dom.documentElement;
  if (!root) {
    return "";
  }
  return `${serializeNode(root)}\n`;
}
