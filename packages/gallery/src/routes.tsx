import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";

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
import { ActivityPage } from "./pages/ActivityPage.tsx";
import { ExportsPage } from "./pages/ExportsPage.tsx";
import { IdentityPage } from "./pages/IdentityPage.tsx";
import { ReferencesPage } from "./pages/ReferencesPage.tsx";
import { RenderSurfacePage } from "./pages/RenderSurfacePage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { ThemesPage } from "./pages/ThemesPage.tsx";
import { TypographyPage } from "./pages/TypographyPage.tsx";
import { comparePath, variantPath } from "./router.ts";
import { loadComparePreferencesFromService, useGalleryViewport } from "./store.ts";
import {
  DEFAULT_PREVIEW_OPTIONS,
  type DesignsResponse,
  type GalleryItem,
  type PreviewOptions,
} from "./types.ts";

export const designsQueryKey = ["gallery", "designs"] as const;

interface PreviewContextValue {
  preview: PreviewOptions;
  setPreview: (next: PreviewOptions) => void;
}

const PreviewContext = createContext<PreviewContextValue | null>(null);

function usePreview(): PreviewContextValue {
  const value = useContext(PreviewContext);
  if (!value) {
    throw new Error("PreviewContext missing");
  }
  return value;
}

function readRenderPreview(search: {
  bg?: string | undefined;
  custom?: string | undefined;
  actual?: string | undefined;
}): PreviewOptions {
  const background = search.bg;
  const customColor = search.custom ?? DEFAULT_PREVIEW_OPTIONS.customColor;
  const actualSize = search.actual === "1";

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

function navForPathname(pathname: string): GalleryNavId {
  if (pathname === "/boards" || pathname.startsWith("/board/")) {
    return "boards";
  }
  if (pathname === "/compare") {
    return "compare";
  }
  if (pathname === "/references") {
    return "references";
  }
  if (pathname === "/identity") {
    return "identity";
  }
  if (pathname === "/themes") {
    return "themes";
  }
  if (pathname === "/typography") {
    return "typography";
  }
  if (pathname === "/exports") {
    return "exports";
  }
  if (pathname === "/activity") {
    return "activity";
  }
  if (pathname === "/settings") {
    return "settings";
  }
  return "designs";
}

function useDesignsQuery() {
  return useQuery({
    queryKey: designsQueryKey,
    queryFn: async (): Promise<DesignsResponse> => {
      const response = await fetchDesigns();
      return {
        ...response,
        boards: response.boards ?? [],
        identities: (response.identities ?? []).map((identity) => ({
          ...identity,
          wordmarks: identity.wordmarks ?? {},
          lockups: identity.lockups ?? {},
          themes: identity.themes ?? { default: "default", available: ["default"] },
          exportProfiles: identity.exportProfiles ?? {},
        })),
        fonts: response.fonts ?? [],
      };
    },
  });
}

function useSpaAnchorNavigation(): void {
  const router = useRouter();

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
      const next = `${url.pathname}${url.search}`;
      const current = `${window.location.pathname}${window.location.search}`;
      if (next !== current) {
        router.history.push(next);
      }
    };

    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [router]);
}

function ComparePreferencesBootstrap(): null {
  useEffect(() => {
    void loadComparePreferencesFromService();
  }, []);

  return null;
}

function DesignsHotReload(): null {
  const queryClient = useQueryClient();

  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) {
      return;
    }
    const onDesignsChanged = () => {
      void queryClient.invalidateQueries({ queryKey: designsQueryKey });
    };
    hot.on("motif:designs-changed", onDesignsChanged);
    return () => {
      hot.off("motif:designs-changed", onDesignsChanged);
    };
  }, [queryClient]);

  return null;
}

function MotifBridgeHost({
  data,
  currentItem,
}: {
  data: DesignsResponse;
  currentItem: GalleryItem | null;
}): null {
  const router = useRouter();

  useEffect(() => {
    const items = toGalleryItems(data);
    installMotifBridge({
      list: async () => items,
      select: async (selector: string) => {
        const { designId, variantId } = parseSelector(selector);
        router.history.push(variantPath(designId, variantId));
      },
      compare: async (left: string, right: string) => {
        router.history.push(comparePath(left, right));
      },
      current: () => currentItem,
    });
    return () => uninstallMotifBridge();
  }, [data, currentItem, router]);

  return null;
}

function useSyncedSelection(
  designId: string | undefined,
  variantId: string | undefined,
  data: DesignsResponse | undefined,
): GalleryItem | null {
  const setSelection = useGalleryViewport((s) => s.setSelection);

  const item = useMemo(() => {
    if (!data || !designId || !variantId) {
      return null;
    }
    const design = data.designs.find((entry) => entry.id === designId);
    const variant = design?.variants.find((entry) => entry.id === variantId);
    if (!design || !variant) {
      return null;
    }
    return {
      designId: design.id,
      variantId: variant.id,
      designTitle: design.title,
      ...(variant.title !== undefined ? { variantTitle: variant.title } : {}),
      selector: buildSelector(design.id, variant.id),
    };
  }, [data, designId, variantId]);

  useEffect(() => {
    setSelection(item?.designId ?? null, item?.variantId ?? null);
  }, [item, setSelection]);

  return item;
}

function LoadingShell({ children }: { children?: ReactNode }) {
  return (
    <div className="font-display grid min-h-screen place-items-center text-paper-muted">
      {children ?? "Loading gallery…"}
    </div>
  );
}

function RootLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const bare = pathname.startsWith("/render/");
  const designsQuery = useDesignsQuery();
  const [preview, setPreview] = useState<PreviewOptions>(DEFAULT_PREVIEW_OPTIONS);
  const previewValue = useMemo(
    () => ({ preview, setPreview }),
    [preview],
  );
  useSpaAnchorNavigation();

  if (designsQuery.isError) {
    const message =
      designsQuery.error instanceof Error
        ? designsQuery.error.message
        : String(designsQuery.error);
    return (
      <LoadingShell>
        <ErrorState message={message} />
      </LoadingShell>
    );
  }

  if (!designsQuery.data) {
    return <LoadingShell />;
  }

  const data = designsQuery.data;

  const body = (
    <PreviewContext.Provider value={previewValue}>
      <ComparePreferencesBootstrap />
      <DesignsHotReload />
      <Outlet />
    </PreviewContext.Provider>
  );

  if (bare) {
    return body;
  }

  return (
    <AppShell
      active={navForPathname(pathname)}
      projectRoot={data.projectRoot}
      designCount={data.designs.length}
      boardCount={data.boards.length}
    >
      {body}
    </AppShell>
  );
}

function OverviewRoute() {
  const designsQuery = useDesignsQuery();
  const data = designsQuery.data;
  if (!data) {
    return null;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      <OverviewPage
        projectRoot={data.projectRoot}
        designs={data.designs}
        boards={data.boards}
      />
    </>
  );
}

function BoardsRoute() {
  const designsQuery = useDesignsQuery();
  const data = designsQuery.data;
  if (!data) {
    return null;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      <BoardsPage
        boards={data.boards}
        designIds={data.designs.map((design) => design.id)}
        {...(data.designs[0]?.id !== undefined
          ? { defaultDesignId: data.designs[0].id }
          : {})}
      />
    </>
  );
}

function CompareRoute() {
  const designsQuery = useDesignsQuery();
  const search = compareRoute.useSearch();
  const { preview, setPreview } = usePreview();
  const data = designsQuery.data;
  if (!data) {
    return null;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      <ComparePage
        left={search.left ?? null}
        right={search.right ?? null}
        data={data}
        preview={preview}
        onPreviewChange={setPreview}
      />
    </>
  );
}

function ReferencesRoute() {
  const designsQuery = useDesignsQuery();
  const data = designsQuery.data;
  const { preview, setPreview } = usePreview();
  if (!data) {
    return null;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      <ReferencesPage
        projectRoot={data.projectRoot}
        designs={data.designs}
        identities={data.identities}
        preview={preview}
        onPreviewChange={setPreview}
      />
    </>
  );
}

function IdentityRoute() {
  const designsQuery = useDesignsQuery();
  const data = designsQuery.data;
  if (!data) {
    return null;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      <IdentityPage
        identities={data.identities}
        designs={data.designs}
      />
    </>
  );
}

function ThemesRoute() {
  const designsQuery = useDesignsQuery();
  const data = designsQuery.data;
  if (!data) {
    return null;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      <ThemesPage identities={data.identities} />
    </>
  );
}

function TypographyRoute() {
  const designsQuery = useDesignsQuery();
  const data = designsQuery.data;
  if (!data) {
    return null;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      <TypographyPage
        designs={data.designs}
        identities={data.identities}
        fonts={data.fonts}
      />
    </>
  );
}

function ExportsRoute() {
  const designsQuery = useDesignsQuery();
  const data = designsQuery.data;
  if (!data) {
    return null;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      <ExportsPage
        identities={data.identities}
        projectRoot={data.projectRoot}
      />
    </>
  );
}

function ActivityRoute() {
  const designsQuery = useDesignsQuery();
  const data = designsQuery.data;
  if (!data) {
    return null;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      <ActivityPage />
    </>
  );
}

function SettingsRoute() {
  const designsQuery = useDesignsQuery();
  const data = designsQuery.data;
  if (!data) {
    return null;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      <SettingsPage />
    </>
  );
}

function BoardRoute() {
  const designsQuery = useDesignsQuery();
  const { boardId } = boardRoute.useParams();
  const search = useRouterState({ select: (s) => s.location.searchStr });
  const data = designsQuery.data;
  if (!data) {
    return null;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      <BoardPage
        boardId={boardId}
        search={search}
        {...(data.designs[0]?.id !== undefined
          ? { defaultDesignId: data.designs[0].id }
          : {})}
        {...(data.designs.length >= 2
          ? {
              compareDesignIds: [data.designs[0]!.id, data.designs[1]!.id],
            }
          : {})}
      />
    </>
  );
}

function DesignGridRoute() {
  const designsQuery = useDesignsQuery();
  const { designId } = designGridRoute.useParams();
  const { preview, setPreview } = usePreview();
  const data = designsQuery.data;
  if (!data) {
    return null;
  }
  const design = data.designs.find((entry) => entry.id === designId);
  return (
    <>
      <MotifBridgeHost data={data} currentItem={null} />
      {design ? (
        <DesignGridPage
          design={design}
          preview={preview}
          onPreviewChange={setPreview}
        />
      ) : (
        <ErrorState message={`Design not found: ${designId}`} />
      )}
    </>
  );
}

function DesignDetailRoute() {
  const designsQuery = useDesignsQuery();
  const { designId, _splat: variantSplat } = designDetailRoute.useParams();
  const variantId = variantSplat ?? undefined;
  const { preview, setPreview } = usePreview();
  const data = designsQuery.data;
  const currentItem = useSyncedSelection(designId, variantId, data);
  if (!data) {
    return null;
  }
  if (!variantId) {
    return <ErrorState message={`Variant not found for design: ${designId}`} />;
  }
  const design = data.designs.find((entry) => entry.id === designId);
  return (
    <>
      <MotifBridgeHost data={data} currentItem={currentItem} />
      {design ? (
        <DesignDetailPage
          design={design}
          variantId={variantId}
          projectRoot={data.projectRoot}
          preview={preview}
          onPreviewChange={setPreview}
        />
      ) : (
        <ErrorState message={`Design not found: ${designId}`} />
      )}
    </>
  );
}

function RenderRoute() {
  const designsQuery = useDesignsQuery();
  const { designId, _splat: variantSplat } = renderRoute.useParams();
  const variantId = variantSplat ?? undefined;
  const search = renderRoute.useSearch();
  const data = designsQuery.data;
  const currentItem = useSyncedSelection(designId, variantId, data);

  if (!data || !variantId) {
    return null;
  }
  const design = data.designs.find((entry) => entry.id === designId);
  if (!design) {
    return <ErrorState message={`Design not found: ${designId}`} />;
  }
  return (
    <>
      <MotifBridgeHost data={data} currentItem={currentItem} />
      <RenderSurfacePage
        design={design}
        variantId={variantId}
        preview={readRenderPreview(search)}
      />
    </>
  );
}

function UnknownRoute() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return <ErrorState message={`Unknown route: ${pathname}`} />;
}

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: UnknownRoute,
});

const overviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: OverviewRoute,
});

const boardsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/boards",
  component: BoardsRoute,
});

const referencesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/references",
  component: ReferencesRoute,
});

const identityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/identity",
  component: IdentityRoute,
});

const themesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/themes",
  component: ThemesRoute,
});

const typographyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/typography",
  component: TypographyRoute,
});

const exportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/exports",
  component: ExportsRoute,
});

const activityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/activity",
  component: ActivityRoute,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsRoute,
});

const compareRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/compare",
  validateSearch: (
    search: Record<string, unknown>,
  ): { left?: string; right?: string } => {
    const result: { left?: string; right?: string } = {};
    if (typeof search.left === "string") {
      result.left = search.left;
    }
    if (typeof search.right === "string") {
      result.right = search.right;
    }
    return result;
  },
  component: CompareRoute,
});

const boardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/board/$boardId",
  component: BoardRoute,
});

/** Variant id may contain `/` (matrix cells) — splat preserves the old regex shape. */
const designDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/design/$designId/$",
  component: DesignDetailRoute,
});

const designGridRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/design/$designId",
  component: DesignGridRoute,
});

const renderRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/render/$designId/$",
  validateSearch: (
    search: Record<string, unknown>,
  ): { bg?: string; custom?: string; actual?: string } => {
    const result: { bg?: string; custom?: string; actual?: string } = {};
    if (typeof search.bg === "string") {
      result.bg = search.bg;
    }
    if (typeof search.custom === "string") {
      result.custom = search.custom;
    }
    if (typeof search.actual === "string") {
      result.actual = search.actual;
    }
    return result;
  },
  component: RenderRoute,
});

const routeTree = rootRoute.addChildren([
  overviewRoute,
  boardsRoute,
  referencesRoute,
  identityRoute,
  themesRoute,
  typographyRoute,
  exportsRoute,
  activityRoute,
  settingsRoute,
  compareRoute,
  boardRoute,
  designDetailRoute,
  designGridRoute,
  renderRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
