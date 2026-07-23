import { EmptyState, Layout } from "../components/Layout.tsx";
import { boardPath } from "../router.ts";
import type { GalleryBoard } from "../types.ts";

interface BoardsPageProps {
  boards: GalleryBoard[];
  defaultDesignId?: string | undefined;
}

export function BoardsPage({ boards, defaultDesignId }: BoardsPageProps) {
  return (
    <Layout
      title="Boards"
      subtitle="Contact sheets, brand themes, and project boards"
      breadcrumbs={[{ label: "Boards" }]}
    >
      {boards.length === 0 ? (
        <EmptyState message="No boards available." />
      ) : (
        <div class="board-grid">
          {boards.map((board) => {
            const query =
              board.kind === "builtin" && defaultDesignId
                ? { design: defaultDesignId }
                : {};
            return (
              <a
                key={board.id}
                class="board-card"
                href={boardPath(board.id, query)}
              >
                <span class={`badge ${board.kind === "builtin" ? "" : "badge-muted"} board-kind`}>
                  {board.kind === "builtin" ? "Built-in" : "Project"}
                </span>
                <strong>{board.title}</strong>
                <span class="design-card-meta">
                  <code>{board.id}</code>
                  {board.sourcePath ? ` · ${board.sourcePath}` : null}
                </span>
              </a>
            );
          })}
        </div>
      )}
    </Layout>
  );
}
