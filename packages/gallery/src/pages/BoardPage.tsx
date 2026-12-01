import { useEffect, useState } from "preact/hooks";

import { boardSvgUrl } from "../api.ts";
import { EmptyState, Layout } from "../components/Layout.tsx";
import { boardPath, boardsPath } from "../router.ts";

interface BoardPageProps {
  boardId: string;
  search: string;
  /** First design id for helpful fallback links. */
  defaultDesignId?: string | undefined;
  /** First two design ids for identity-comparison hints. */
  compareDesignIds?: readonly string[] | undefined;
}

function readBoardQuery(search: string): Record<string, string> {
  const params = new URLSearchParams(search);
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

export function BoardPage({
  boardId,
  search,
  defaultDesignId,
  compareDesignIds,
}: BoardPageProps) {
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("fit");
  const query = readBoardQuery(search);
  const src = boardSvgUrl(boardId, query);
  const subtitle = search.length > 0 ? `${boardId}${search}` : boardId;

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);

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
      <div class="board-toolbar">
        <div class="segmented" role="group" aria-label="Board scale">
          <button
            type="button"
            class={viewMode === "fit" ? "segment active" : "segment"}
            onClick={() => setViewMode("fit")}
          >
            Fit width
          </button>
          <button
            type="button"
            class={viewMode === "actual" ? "segment active" : "segment"}
            onClick={() => setViewMode("actual")}
          >
            Actual size
          </button>
        </div>
        <a class="board-open-raw" href={src} target="_blank" rel="noreferrer">
          Open SVG
        </a>
      </div>

      <div
        class={
          viewMode === "actual"
            ? "board-surface board-surface-actual"
            : "board-surface"
        }
      >
        {loadError ? (
          <p class="error">{loadError}</p>
        ) : (
          <img
            class={
              viewMode === "actual" ? "board-image board-image-actual" : "board-image"
            }
            src={src}
            alt={`Board ${boardId}`}
          />
        )}
      </div>
      <p class="compare-meta">
        Full board sheet above (scroll if needed). Index:{" "}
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
