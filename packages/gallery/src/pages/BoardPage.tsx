import { useEffect, useMemo, useState } from "react";
import { Tabs } from "@motif/ui";

import { boardSvgUrl } from "../api.ts";
import { ArtboardViewport, defaultViewBox } from "../artboard/index.ts";
import { EmptyState, Layout } from "../components/Layout.tsx";
import { boardPath, boardsPath } from "../router.ts";
import { DEFAULT_PREVIEW_OPTIONS, type PreviewOptions } from "../types.ts";

interface BoardPageProps {
  boardId: string;
  search: string;
  /** First design id for helpful fallback links. */
  defaultDesignId?: string | undefined;
  /** First two design ids for identity-comparison hints. */
  compareDesignIds?: readonly string[] | undefined;
}

function readBoardQuery(search: string): Record<string, string> {
  const params = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  );
  const query: Record<string, string> = {};
  const design = params.get("design");
  const designs = params.get("designs");
  if (design) {
    query.design = design;
  }
  if (designs) {
    query.designs = designs;
  }
  return query;
}

type ViewMode = "fit" | "actual";

const BOARD_SIZE_FALLBACK = { width: 1200, height: 800 } as const;

export function BoardPage({
  boardId,
  search,
  defaultDesignId,
  compareDesignIds,
}: BoardPageProps) {
  const [loadError, setLoadError] = useState<string | null>(null);
  const [svgReady, setSvgReady] = useState(false);
  const [pixelSize, setPixelSize] = useState<{ width: number; height: number }>({
    width: BOARD_SIZE_FALLBACK.width,
    height: BOARD_SIZE_FALLBACK.height,
  });
  const [viewMode, setViewMode] = useState<ViewMode>("fit");
  const query = readBoardQuery(search);
  const src = boardSvgUrl(boardId, query);
  const subtitle = search.length > 0 ? `${boardId}${search}` : boardId;

  const preview: PreviewOptions = useMemo(
    () => ({
      ...DEFAULT_PREVIEW_OPTIONS,
      actualSize: viewMode === "actual",
    }),
    [viewMode],
  );

  const viewBox = useMemo(
    () => defaultViewBox(pixelSize.width, pixelSize.height),
    [pixelSize.width, pixelSize.height],
  );

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    setSvgReady(false);

    void (async () => {
      try {
        const response = await fetch(src);
        if (cancelled) {
          return;
        }
        if (!response.ok) {
          const body = (await response.text()).trim();
          let message = body;
          try {
            const parsed = JSON.parse(body) as { error?: string };
            if (typeof parsed.error === "string" && parsed.error.length > 0) {
              message = parsed.error;
            }
          } catch {
            // Keep raw body for non-JSON errors.
          }
          setLoadError(
            message.length > 0
              ? message
              : `Failed to load board: ${boardId} (${response.status})`,
          );
          return;
        }
        setLoadError(null);
        setSvgReady(true);
      } catch (error: unknown) {
        if (cancelled) {
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        setLoadError(message);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [src, boardId]);

  useEffect(() => {
    if (!svgReady || loadError) {
      return;
    }
    let cancelled = false;
    const probe = new Image();
    probe.onload = () => {
      if (cancelled) {
        return;
      }
      if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
        setPixelSize({
          width: probe.naturalWidth,
          height: probe.naturalHeight,
        });
      }
    };
    probe.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, svgReady, loadError]);

  if (boardId.length === 0) {
    return (
      <Layout title="Board">
        <EmptyState message="Open /board/&lt;board-id&gt; to preview a board." />
      </Layout>
    );
  }

  const brandThemeHref =
    defaultDesignId !== undefined
      ? boardPath("brand-theme", { design: defaultDesignId })
      : boardsPath();

  const identityHref =
    compareDesignIds !== undefined && compareDesignIds.length >= 2
      ? boardPath("identity-comparison", {
          designs: `${compareDesignIds[0]},${compareDesignIds[1]}`,
        })
      : null;

  return (
    <Layout
      title="Board"
      subtitle={subtitle}
      breadcrumbs={[
        { label: "Boards", href: boardsPath() },
        { label: boardId },
      ]}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <Tabs.Root
          value={viewMode}
          onValueChange={(value) => {
            if (value === "fit" || value === "actual") {
              setViewMode(value);
            }
          }}
        >
          <Tabs.List aria-label="Board scale">
            <Tabs.Tab value="fit">Fit width</Tabs.Tab>
            <Tabs.Tab value="actual">Actual size</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
        {svgReady ? (
          <a
            className="text-[0.875rem] text-accent"
            href={src}
            target="_blank"
            rel="noreferrer"
          >
            Open SVG
          </a>
        ) : null}
      </div>

      <div className="max-h-[calc(100vh-220px)] min-h-[320px]">
        {loadError ? (
          <p className="text-danger">{loadError}</p>
        ) : svgReady ? (
          <ArtboardViewport
            src={src}
            alt={`Board ${boardId}`}
            pixelWidth={pixelSize.width}
            pixelHeight={pixelSize.height}
            viewBox={viewBox}
            options={preview}
          />
        ) : (
          <p className="text-paper-muted">Loading board…</p>
        )}
      </div>
      <p className="mt-3 text-[0.875rem] text-paper-muted">
        Full board sheet above (pan and zoom with the artboard). Index:{" "}
        <a href={boardsPath()}>/boards</a>
        {" · "}
        <a href={brandThemeHref}>
          brand-theme
          {defaultDesignId ? `?design=${defaultDesignId}` : ""}
        </a>
        {identityHref ? (
          <>
            {" · "}
            <a href={identityHref}>identity-comparison</a>
          </>
        ) : null}
      </p>
    </Layout>
  );
}