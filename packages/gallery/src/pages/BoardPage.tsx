import { useState } from "preact/hooks";

import { boardSvgUrl } from "../api.ts";
import { EmptyState, Layout } from "../components/Layout.tsx";
import { boardPath } from "../router.ts";

interface BoardPageProps {
  boardId: string;
  search: string;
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

export function BoardPage({ boardId, search }: BoardPageProps) {
  const [loadError, setLoadError] = useState<string | null>(null);
  const query = readBoardQuery(search);
  const src = boardSvgUrl(boardId, query);
  const subtitle = search.length > 0 ? `${boardId}${search}` : boardId;

  if (boardId.length === 0) {
    return (
      <Layout title="Board">
        <EmptyState message="Open /board/&lt;board-id&gt; to preview a board." />
      </Layout>
    );
  }

  return (
    <Layout title="Board" subtitle={subtitle} breadcrumbs={[
      { label: "Boards", href: "/boards" },
      { label: boardId },
    ]}>
      <div class="board-surface">
        {loadError ? (
          <p class="error">{loadError}</p>
        ) : (
          <img
            class="board-image"
            src={src}
            alt={`Board ${boardId}`}
            onError={() => {
              setLoadError(`Failed to load board: ${boardId}`);
            }}
          />
        )}
      </div>
      <p class="compare-meta">
        Open the boards index for built-in and project boards, or jump to{" "}
        <a href={boardPath("brand-theme", { design: "hello" })}>
          brand-theme?design=hello
        </a>
        .
      </p>
    </Layout>
  );
}
