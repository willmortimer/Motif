import type { Element, Node } from "@xmldom/xmldom";

import { parseSvg } from "./parse.ts";
import { serializeSvg } from "./serialize.ts";
import { describeElementPath } from "./viewport.ts";
import type {
  SanitizeSvgResult,
  SvgDiagnostic,
  SvgDocument,
  SvgSanitizePolicy,
} from "./types.ts";

const DEFAULT_POLICY: SvgSanitizePolicy = {
  allowScripts: false,
  allowExternalRefs: false,
  maxElements: 50_000,
};

const EVENT_ATTR_RE = /^on/i;

/** href-like attribute local names. */
const HREF_ATTRS = new Set(["href", "xlink:href"]);

function localName(el: Element): string {
  return (el.localName ?? el.nodeName).toLowerCase();
}

function attrLocalName(name: string): string {
  const idx = name.indexOf(":");
  return (idx >= 0 ? name.slice(idx + 1) : name).toLowerCase();
}

function isHrefAttr(name: string): boolean {
  const lower = name.toLowerCase();
  return HREF_ATTRS.has(lower) || attrLocalName(name) === "href";
}

/**
 * Classify a URL reference.
 * - `http`, `https`, `file` are external
 * - `data:` is only permitted on `<image>` (see policy notes)
 * - `#` fragment and relative paths are local
 */
function classifyRef(
  value: string,
): "external" | "data" | "local" | "empty" {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return "empty";
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("http://") ||
    lower.startsWith("https://") ||
    lower.startsWith("file:")
  ) {
    return "external";
  }
  if (lower.startsWith("data:")) {
    return "data";
  }
  return "local";
}

function countElements(root: Element): number {
  let count = 0;
  const walk = (el: Element): void => {
    count += 1;
    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        walk(child as Element);
      }
    }
  };
  walk(root);
  return count;
}

/**
 * Detect cyclic id references via `<use href="#id">` chains.
 * Reports diagnostics; does not remove nodes.
 */
function detectCyclicIds(root: Element, diagnostics: SvgDiagnostic[]): void {
  const idToElement = new Map<string, Element>();
  const collect = (el: Element): void => {
    const id = el.getAttribute("id");
    if (id) {
      idToElement.set(id, el);
    }
    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        collect(child as Element);
      }
    }
  };
  collect(root);

  const useTargets = (el: Element): string | undefined => {
    if (localName(el) !== "use") {
      return undefined;
    }
    const href =
      el.getAttribute("href") ??
      el.getAttribute("xlink:href") ??
      el.getAttributeNS?.("http://www.w3.org/1999/xlink", "href");
    if (!href) {
      return undefined;
    }
    const trimmed = href.trim();
    if (trimmed.startsWith("#")) {
      return trimmed.slice(1);
    }
    return undefined;
  };

  // Build adjacency: use-element-id → referenced id (only when use itself has id,
  // or walk from each use to see if following refs cycles through use graph).
  // Cycle detection: from each <use>, follow #id if target contains another <use>
  // that references back. Simpler: graph of id → referenced id via use on that element
  // or nested uses under that id's element.
  const edges = new Map<string, Set<string>>();

  const addEdge = (from: string, to: string): void => {
    let set = edges.get(from);
    if (!set) {
      set = new Set();
      edges.set(from, set);
    }
    set.add(to);
  };

  const walkUses = (el: Element, owningIds: string[]): void => {
    const id = el.getAttribute("id");
    const nextOwning = id ? [...owningIds, id] : owningIds;
    const target = useTargets(el);
    if (target) {
      for (const owner of nextOwning.length > 0 ? nextOwning : ["__root__"]) {
        addEdge(owner, target);
      }
      // Also edge from the use's own anonymous node keyed by path — use target id
      // as a node that may point onward when that element has nested uses.
      addEdge(`use:${describeElementPath(el)}`, target);
    }
    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        walkUses(child as Element, nextOwning);
      }
    }
  };
  walkUses(root, []);

  // Expand: id A references B if a use under A's element points to B.
  // Follow id → id edges only (skip use: path keys for cycle report among resource ids).
  const idEdges = new Map<string, Set<string>>();
  for (const [from, tos] of edges) {
    if (from.startsWith("use:")) continue;
    if (from === "__root__") continue;
    idEdges.set(from, tos);
  }

  // Also: for each use target id, if that element's subtree uses another id, link them.
  for (const [id, el] of idToElement) {
    const nested: string[] = [];
    const findUses = (node: Element): void => {
      const t = useTargets(node);
      if (t) nested.push(t);
      const children = node.childNodes;
      for (let i = 0; i < children.length; i++) {
        const child = children.item(i);
        if (child && child.nodeType === 1) {
          findUses(child as Element);
        }
      }
    };
    findUses(el);
    for (const t of nested) {
      addEdge(id, t);
      let set = idEdges.get(id);
      if (!set) {
        set = new Set();
        idEdges.set(id, set);
      }
      set.add(t);
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const reportCycle = (stack: string[]): void => {
    diagnostics.push({
      severity: "warning",
      code: "svg_cyclic_id",
      message: `Cyclic id reference detected: ${stack.join(" -> ")}`,
    });
  };

  const dfs = (id: string, stack: string[]): void => {
    if (visiting.has(id)) {
      const start = stack.indexOf(id);
      reportCycle(start >= 0 ? [...stack.slice(start), id] : [...stack, id]);
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    stack.push(id);
    const tos = idEdges.get(id);
    if (tos) {
      for (const to of tos) {
        dfs(to, stack);
      }
    }
    stack.pop();
    visiting.delete(id);
    visited.add(id);
  };

  for (const id of idEdges.keys()) {
    dfs(id, []);
  }
}

function removeChild(parent: Node, child: Node): void {
  parent.removeChild(child);
}

/**
 * Sanitize an SVG source string according to policy.
 *
 * Default policy rejects active content by stripping offending nodes/attrs
 * and returning severity `"error"` diagnostics — it does not throw on scripts.
 */
export function sanitizeSvg(
  source: string,
  policy: Partial<SvgSanitizePolicy> = {},
): SanitizeSvgResult {
  const resolved: SvgSanitizePolicy = {
    allowScripts: policy.allowScripts ?? DEFAULT_POLICY.allowScripts,
    allowExternalRefs:
      policy.allowExternalRefs ?? DEFAULT_POLICY.allowExternalRefs,
    maxElements: policy.maxElements ?? DEFAULT_POLICY.maxElements,
  };

  const diagnostics: SvgDiagnostic[] = [];
  let doc: SvgDocument;
  try {
    doc = parseSvg(source);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Parse failed";
    return {
      svg: "",
      diagnostics: [
        {
          severity: "error",
          code: "svg_sanitize_parse_failed",
          message,
        },
      ],
    };
  }

  const root = doc.dom.documentElement;
  if (!root) {
    return {
      svg: "",
      diagnostics: [
        {
          severity: "error",
          code: "svg_sanitize_empty",
          message: "Document has no root element",
        },
      ],
    };
  }

  const total = countElements(root);
  if (total > resolved.maxElements) {
    diagnostics.push({
      severity: "error",
      code: "svg_max_elements",
      message: `Element count ${total} exceeds maxElements ${resolved.maxElements}`,
      path: describeElementPath(root),
    });
    // Still continue sanitizing the truncated-risk document; caller may discard.
  }

  const toRemove: Element[] = [];

  const visit = (el: Element): void => {
    const name = localName(el);
    const path = describeElementPath(el);

    // script
    if (name === "script" && !resolved.allowScripts) {
      diagnostics.push({
        severity: "error",
        code: "svg_script_removed",
        message: "Removed <script> element",
        path,
      });
      toRemove.push(el);
      return;
    }

    // foreignObject
    if (name === "foreignobject") {
      diagnostics.push({
        severity: "error",
        code: "svg_foreign_object_removed",
        message: "Removed <foreignObject> element",
        path,
      });
      toRemove.push(el);
      return;
    }

    // Event handler attributes (on*)
    const attrs = el.attributes;
    const attrNames: string[] = [];
    if (attrs) {
      for (let i = 0; i < attrs.length; i++) {
        const attr = attrs.item(i);
        if (attr) attrNames.push(attr.name);
      }
    }

    for (const attrName of attrNames) {
      if (EVENT_ATTR_RE.test(attrName)) {
        if (!resolved.allowScripts) {
          diagnostics.push({
            severity: "error",
            code: "svg_event_handler_removed",
            message: `Removed event handler attribute ${attrName}`,
            path,
          });
          el.removeAttribute(attrName);
        }
        continue;
      }

      if (isHrefAttr(attrName)) {
        const value = el.getAttribute(attrName) ?? "";
        const kind = classifyRef(value);

        if (kind === "external" && !resolved.allowExternalRefs) {
          diagnostics.push({
            severity: "error",
            code: "svg_external_ref_removed",
            message: `Removed external reference on ${attrName}`,
            path,
          });
          el.removeAttribute(attrName);
          continue;
        }

        // data: allowed only on <image> (embedded raster). Stripped elsewhere.
        // allowExternalRefs controls http/https/file only; defaults false.
        if (kind === "data" && name !== "image") {
          diagnostics.push({
            severity: "error",
            code: "svg_data_ref_removed",
            message: `Removed data: URI on ${attrName} (only allowed on image)`,
            path,
          });
          el.removeAttribute(attrName);
        }
      }
    }

    // Snapshot children before mutation
    const childEls: Element[] = [];
    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        childEls.push(child as Element);
      }
    }
    for (const child of childEls) {
      visit(child);
    }
  };

  visit(root);

  for (const el of toRemove) {
    const parent = el.parentNode;
    if (parent) {
      removeChild(parent, el);
    }
  }

  detectCyclicIds(root, diagnostics);

  return {
    svg: serializeSvg(doc),
    diagnostics,
  };
}

export { DEFAULT_POLICY };
