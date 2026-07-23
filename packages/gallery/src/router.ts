import { useEffect, useState } from "preact/hooks";

export interface LocationState {
  pathname: string;
  search: string;
}

export function useLocation(): LocationState {
  const [location, setLocation] = useState<LocationState>(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
  }));

  useEffect(() => {
    const onPopState = () => {
      setLocation({
        pathname: window.location.pathname,
        search: window.location.search,
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  return location;
}

/** @deprecated Use useLocation().pathname */
export function usePathname(): string {
  return useLocation().pathname;
}

export function navigate(path: string): void {
  const current = `${window.location.pathname}${window.location.search}`;
  if (path === current) {
    return;
  }
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export interface DesignRoute {
  kind: "overview";
}

export interface BoardsListRoute {
  kind: "boards";
}

export interface DesignGridRoute {
  kind: "design";
  designId: string;
}

export interface DesignDetailRoute {
  kind: "design-detail";
  designId: string;
  variantId: string;
}

export interface RenderRoute {
  kind: "render";
  designId: string;
  variantId: string;
}

export interface CompareRoute {
  kind: "compare";
  left: string | null;
  right: string | null;
}

export interface BoardRoute {
  kind: "board";
  boardId: string;
  search: string;
}

export type AppRoute =
  | DesignRoute
  | BoardsListRoute
  | DesignGridRoute
  | DesignDetailRoute
  | RenderRoute
  | CompareRoute
  | BoardRoute
  | { kind: "unknown" };

export function parseRoute(pathname: string, search = ""): AppRoute {
  if (pathname === "/" || pathname === "") {
    return { kind: "overview" };
  }

  if (pathname === "/boards" || pathname === "/boards/") {
    return { kind: "boards" };
  }

  if (pathname === "/compare") {
    const params = new URLSearchParams(search);
    return {
      kind: "compare",
      left: params.get("left"),
      right: params.get("right"),
    };
  }

  const boardMatch = pathname.match(/^\/board\/([^/]+)\/?$/);
  if (boardMatch) {
    return {
      kind: "board",
      boardId: decodeURIComponent(boardMatch[1] ?? ""),
      search,
    };
  }

  const renderMatch = pathname.match(/^\/render\/([^/]+)\/(.+)$/);
  if (renderMatch) {
    return {
      kind: "render",
      designId: decodeURIComponent(renderMatch[1] ?? ""),
      variantId: decodeURIComponent(renderMatch[2] ?? ""),
    };
  }

  const detailMatch = pathname.match(/^\/design\/([^/]+)\/(.+)$/);
  if (detailMatch) {
    return {
      kind: "design-detail",
      designId: decodeURIComponent(detailMatch[1] ?? ""),
      variantId: decodeURIComponent(detailMatch[2] ?? ""),
    };
  }

  const gridMatch = pathname.match(/^\/design\/([^/]+)\/?$/);
  if (gridMatch) {
    return {
      kind: "design",
      designId: decodeURIComponent(gridMatch[1] ?? ""),
    };
  }

  return { kind: "unknown" };
}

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
