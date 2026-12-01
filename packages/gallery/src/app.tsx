import { useCallback, useEffect, useMemo, useState } from "preact/hooks";

import { buildSelector, fetchDesigns, parseSelector } from "./api.ts";
import {
  AppShell,
  ErrorState,
  type GalleryNavId,
} from "./components/AppShell.tsx";
import {
  installMotifBridge,
  uninstallMotifBridge,
} from "./motif-bridge.ts";
import { BoardPage } from "./pages/BoardPage.tsx";
import { BoardsPage } from "./pages/BoardsPage.tsx";
import { ComparePage } from "./pages/ComparePage.tsx";
import { DesignDetailPage } from "./pages/DesignDetailPage.tsx";
import { DesignGridPage } from "./pages/DesignGridPage.tsx";
import { OverviewPage } from "./pages/OverviewPage.tsx";
import { RenderSurfacePage } from "./pages/RenderSurfacePage.tsx";
import {
  comparePath,
  navigate,
  parseRoute,
  renderPath,
  useLocation,
  variantPath,
  type AppRoute,
} from "./router.ts";
import {
  DEFAULT_PREVIEW_OPTIONS,
  type DesignsResponse,
  type GalleryItem,
  type PreviewOptions,
} from "./types.ts";
import "./styles.css";

function readRenderPreview(search: string): PreviewOptions {
  const params = new URLSearchParams(search);
  const background = params.get("bg");
  const customColor = params.get("custom") ?? DEFAULT_PREVIEW_OPTIONS.customColor;
  const actualSize = params.get("actual") === "1";

  if (
    background === "light" ||
    background === "dark" ||
    background === "custom" ||
    background === "transparent"
  ) {
    return { background, customColor, actualSize };
  }

  return { ...DEFAULT_PREVIEW_OPTIONS, actualSize };
}

function toGalleryItems(response: DesignsResponse): GalleryItem[] {
  const items: GalleryItem[] = [];
  for (const design of response.designs) {
    for (const variant of design.variants) {
      items.push({
        designId: design.id,
        variantId: variant.id,
        designTitle: design.title,
        ...(variant.title !== undefined ? { variantTitle: variant.title } : {}),
        selector: buildSelector(design.id, variant.id),
      });
    }
  }
  return items;
}

function navForRoute(kind: AppRoute["kind"]): GalleryNavId {
  switch (kind) {
    case "boards":
    case "board":
      return "boards";
    case "compare":
      return "compare";
    case "overview":
    case "design":
    case "design-detail":
    case "render":
    case "unknown":
      return "designs";
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

export function App() {
  const { pathname, search } = useLocation();
  const route = useMemo(() => parseRoute(pathname, search), [pathname, search]);
  const [data, setData] = useState<DesignsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewOptions>(DEFAULT_PREVIEW_OPTIONS);
  const [currentItem, setCurrentItem] = useState<GalleryItem | null>(null);

  const reloadDesigns = useCallback(async () => {
    try {
      const response = await fetchDesigns();
      setData({
        ...response,
        boards: response.boards ?? [],
      });
      setError(null);
    } catch (loadError: unknown) {
      const message =
        loadError instanceof Error ? loadError.message : String(loadError);
      setError(message);
    }
  }, []);

  useEffect(() => {
    void reloadDesigns();
  }, [reloadDesigns]);

  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) {
      return;
    }
    const onDesignsChanged = () => {
      void reloadDesigns();
    };
    hot.on("motif:designs-changed", onDesignsChanged);
    return () => {
      hot.off("motif:designs-changed", onDesignsChanged);
    };
  }, [reloadDesigns]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const anchor = target.closest("a");
      if (!(anchor instanceof HTMLAnchorElement)) {
        return;
      }
      if (
        anchor.target ||
        anchor.hasAttribute("download") ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const url = new URL(anchor.href);
      if (url.origin !== window.location.origin) {
        return;
      }
      event.preventDefault();
      navigate(`${url.pathname}${url.search}`);
    };

    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  useEffect(() => {
    if (!data) {
      return;
    }

    const items = toGalleryItems(data);
    installMotifBridge({
      list: async () => items,
      select: async (selector: string) => {
        const { designId, variantId } = parseSelector(selector);
        navigate(variantPath(designId, variantId));
      },
      compare: async (left: string, right: string) => {
        navigate(comparePath(left, right));
      },
      current: () => currentItem,
    });

    return () => uninstallMotifBridge();
  }, [data, currentItem]);

  useEffect(() => {
    if (!data) {
      setCurrentItem(null);
      return;
    }

    if (route.kind === "design-detail" || route.kind === "render") {
      const design = data.designs.find((entry) => entry.id === route.designId);
      const variant = design?.variants.find(
        (entry) => entry.id === route.variantId,
      );
      if (design && variant) {
        setCurrentItem({
          designId: design.id,
          variantId: variant.id,
          designTitle: design.title,
          ...(variant.title !== undefined ? { variantTitle: variant.title } : {}),
          selector: buildSelector(design.id, variant.id),
        });
        return;
      }
    }

    setCurrentItem(null);
  }, [data, route]);

  if (error) {
    return (
      <div class="loading-shell">
        <ErrorState message={error} />
      </div>
    );
  }

  if (!data) {
    return <div class="loading-shell">Loading gallery…</div>;
  }

  const shellProps = {
    active: navForRoute(route.kind),
    projectRoot: data.projectRoot,
    designCount: data.designs.length,
    boardCount: data.boards.length,
  };

  let page;
  switch (route.kind) {
    case "overview":
      page = (
        <OverviewPage
          projectRoot={data.projectRoot}
          designs={data.designs}
          boards={data.boards}
        />
      );
      break;
    case "boards":
      page = (
        <BoardsPage
          boards={data.boards}
          designIds={data.designs.map((design) => design.id)}
          {...(data.designs[0]?.id !== undefined
            ? { defaultDesignId: data.designs[0].id }
            : {})}
        />
      );
      break;
    case "design": {
      const design = data.designs.find((entry) => entry.id === route.designId);
      if (!design) {
        page = <ErrorState message={`Design not found: ${route.designId}`} />;
        break;
      }
      page = (
        <DesignGridPage
          design={design}
          preview={preview}
          onPreviewChange={setPreview}
        />
      );
      break;
    }
    case "design-detail": {
      const design = data.designs.find((entry) => entry.id === route.designId);
      if (!design) {
        page = <ErrorState message={`Design not found: ${route.designId}`} />;
        break;
      }
      page = (
        <DesignDetailPage
          design={design}
          variantId={route.variantId}
          preview={preview}
          onPreviewChange={setPreview}
        />
      );
      break;
    }
    case "render": {
      const design = data.designs.find((entry) => entry.id === route.designId);
      if (!design) {
        page = <ErrorState message={`Design not found: ${route.designId}`} />;
        break;
      }
      return (
        <RenderSurfacePage
          design={design}
          variantId={route.variantId}
          preview={readRenderPreview(search)}
        />
      );
    }
    case "compare":
      page = (
        <ComparePage
          left={route.left}
          right={route.right}
          data={data}
          preview={preview}
        />
      );
      break;
    case "board":
      page = (
        <BoardPage
          boardId={route.boardId}
          search={route.search}
          {...(data.designs[0]?.id !== undefined
            ? { defaultDesignId: data.designs[0].id }
            : {})}
          {...(data.designs.length >= 2
            ? {
                compareDesignIds: [data.designs[0]!.id, data.designs[1]!.id],
              }
            : {})}
        />
      );
      break;
    case "unknown":
      page = <ErrorState message={`Unknown route: ${pathname}`} />;
      break;
    default: {
      const _exhaustive: never = route;
      page = <ErrorState message={`Unhandled route: ${JSON.stringify(_exhaustive)}`} />;
      break;
    }
  }

  return <AppShell {...shellProps}>{page}</AppShell>;
}

export function motifRenderUrl(designId: string, variantId: string): string {
  return renderPath(designId, variantId);
}
