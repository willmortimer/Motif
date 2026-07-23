export interface VNode {
  type: string | symbol | ((...args: unknown[]) => unknown);
  props?: Record<string, unknown> | null;
  children?: unknown;
  key?: unknown;
}

const VOID_ELEMENTS = new Set([
  "circle",
  "ellipse",
  "line",
  "path",
  "polygon",
  "polyline",
  "rect",
  "use",
]);

function escapeAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
}

function escapeText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function isVNode(value: unknown): value is VNode {
  if (typeof value !== "object" || value === null || !("type" in value)) {
    return false;
  }
  const type = (value as VNode).type;
  return typeof type === "string" || typeof type === "function";
}

export function isSvgString(value: unknown): value is string {
  return typeof value === "string" && value.trim().startsWith("<svg");
}

function serializeChildren(children: unknown): string {
  if (children === null || children === undefined || children === false) {
    return "";
  }
  if (children === true) {
    return "";
  }
  if (typeof children === "string" || typeof children === "number") {
    return escapeText(String(children));
  }
  if (Array.isArray(children)) {
    return children.map((child) => serializeChildren(child)).join("");
  }
  if (isVNode(children)) {
    return serializeVNode(children);
  }
  return "";
}

function formatPropName(name: string): string {
  return name === "className" ? "class" : name;
}

function formatPropValue(name: string, value: unknown): string {
  if (value === true) {
    return ` ${formatPropName(name)}`;
  }
  return ` ${formatPropName(name)}="${escapeAttr(String(value))}"`;
}

/**
 * Serialize a Preact/React-like VNode tree into an SVG string.
 */
export function serializeVNode(node: VNode): string {
  if (typeof node.type !== "string") {
    throw new Error("Only string element types are supported in v0.1");
  }

  const props = node.props ?? {};
  const children = node.children ?? props.children;
  const attrs = Object.entries(props)
    .filter(([name, value]) => {
      if (name === "children" || name === "key" || name === "ref") {
        return false;
      }
      return value !== false && value !== null && value !== undefined;
    })
    .map(([name, value]) => formatPropValue(name, value))
    .join("");

  const childMarkup = serializeChildren(children);
  if (!childMarkup && VOID_ELEMENTS.has(node.type)) {
    return `<${node.type}${attrs}/>`;
  }

  return `<${node.type}${attrs}>${childMarkup}</${node.type}>`;
}
