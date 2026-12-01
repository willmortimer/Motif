import { DOMParser, type Document, type Element } from "@xmldom/xmldom";

import { resolveViewport, SVG_NS } from "./viewport.ts";
import {
  SvgParseError,
  type SvgDiagnostic,
  type SvgDocument,
  type SvgDocumentInspection,
  type SvgViewport,
} from "./types.ts";

/**
 * Strip or reject DOCTYPE so external entities are never resolved.
 * Motif SVG inputs must not declare a DTD.
 */
function stripDoctype(source: string, diagnostics: SvgDiagnostic[]): string {
  // Match DOCTYPE including internal subset `[...]`. Never resolve entities.
  const doctypeRe = /<!DOCTYPE\b[^\[>]*(\[[\s\S]*?\])?\s*>/gi;
  if (!doctypeRe.test(source)) {
    return source;
  }
  diagnostics.push({
    severity: "warning",
    code: "svg_doctype_stripped",
    message: "DOCTYPE declaration was stripped; external entities are not resolved",
  });
  // Reset lastIndex after .test on a global regex, then strip all DOCTYPEs.
  return source.replace(/<!DOCTYPE\b[^\[>]*(\[[\s\S]*?\])?\s*>/gi, "");
}

function isSvgRoot(el: Element | null): boolean {
  if (!el) {
    return false;
  }
  const local = (el.localName ?? el.nodeName).toLowerCase();
  if (local !== "svg") {
    return false;
  }
  const ns = el.namespaceURI;
  return ns === null || ns === "" || ns === SVG_NS;
}

/**
 * Parse an SVG string into an `SvgDocument`.
 *
 * Security:
 * - DOCTYPE is stripped (no external entity resolution / no network or FS fetch).
 * - Parsing uses `@xmldom/xmldom` DOMParser only — no resource loading.
 */
export function parseSvg(source: string): SvgDocument {
  const diagnostics: SvgDiagnostic[] = [];
  const trimmed = source.trim().replace(/\r\n/g, "\n");
  if (trimmed.length === 0) {
    throw new SvgParseError("SVG source is empty", [
      {
        severity: "error",
        code: "svg_empty",
        message: "SVG source is empty",
      },
    ]);
  }

  const withoutDoctype = stripDoctype(trimmed, diagnostics);

  const parserErrors: SvgDiagnostic[] = [];
  const parser = new DOMParser({
    onError(level, message) {
      if (level === "error" || level === "fatalError") {
        parserErrors.push({
          severity: "error",
          code: "svg_xml_error",
          message: String(message),
        });
      } else if (level === "warning") {
        parserErrors.push({
          severity: "warning",
          code: "svg_xml_warning",
          message: String(message),
        });
      }
    },
  });

  let dom: Document;
  try {
    dom = parser.parseFromString(withoutDoctype, "image/svg+xml");
  } catch (err) {
    throw new SvgParseError(
      err instanceof Error ? err.message : "Failed to parse SVG",
      [...diagnostics, ...parserErrors],
    );
  }

  // xmldom may produce a document with a parsererror element on failure.
  const root = dom.documentElement;
  if (!isSvgRoot(root)) {
    const parserError = root?.getElementsByTagName?.("parsererror")?.[0];
    const detail =
      parserError?.textContent?.trim() ||
      parserErrors[0]?.message ||
      "Document root must be <svg>";
    throw new SvgParseError(detail, [
      ...diagnostics,
      ...parserErrors,
      {
        severity: "error",
        code: "svg_not_svg_root",
        message: detail,
      },
    ]);
  }

  if (parserErrors.some((d) => d.severity === "error")) {
    throw new SvgParseError(parserErrors[0]!.message, [
      ...diagnostics,
      ...parserErrors,
    ]);
  }

  return { dom };
}

/**
 * Ensure the root svg carries the SVG namespace declaration.
 * Mutates the document in place when xmlns is missing.
 */
export function ensureSvgXmlns(doc: SvgDocument): void {
  const root = doc.dom.documentElement;
  if (!root) {
    return;
  }
  const xmlns = root.getAttribute("xmlns");
  if (!xmlns) {
    root.setAttribute("xmlns", SVG_NS);
  }
}

function localName(el: Element): string {
  return (el.localName ?? el.nodeName).toLowerCase();
}

/**
 * Inspect a parsed SVG document: element counts, resource ids, nested svgs, viewports.
 */
export function inspectDocument(doc: SvgDocument): SvgDocumentInspection {
  const root = doc.dom.documentElement;
  if (!root) {
    return {
      elementCount: 0,
      elementCounts: {},
      resourceIds: [],
      nestedSvgCount: 0,
      viewports: [],
    };
  }

  const elementCounts: Record<string, number> = {};
  const resourceIds: string[] = [];
  let elementCount = 0;
  let nestedSvgCount = 0;
  const viewports: SvgViewport[] = [];

  const walk = (el: Element, isRoot: boolean): void => {
    elementCount += 1;
    const name = localName(el);
    elementCounts[name] = (elementCounts[name] ?? 0) + 1;

    const id = el.getAttribute("id");
    if (id) {
      resourceIds.push(id);
    }

    if (name === "svg") {
      if (!isRoot) {
        nestedSvgCount += 1;
      }
      try {
        viewports.push(resolveViewport(el));
      } catch {
        // Nested svg without resolvable viewport — skip rather than crash.
      }
    }

    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        walk(child as Element, false);
      }
    }
  };

  walk(root, true);

  return {
    elementCount,
    elementCounts,
    resourceIds,
    nestedSvgCount,
    viewports,
  };
}
