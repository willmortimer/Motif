import { EmptyState, Layout } from "../components/Layout.tsx";
import { boardPath, boardsPath } from "../router.ts";
import type { GalleryBoard } from "../types.ts";

interface BoardsPageProps {
  boards: GalleryBoard[];
  /** Prefer first library design for single-design boards. */
  defaultDesignId?: string | undefined;
  /** Prefer first two designs for identity-comparison. */
  designIds?: readonly string[] | undefined;
}

function queryForBoard(
  board: GalleryBoard,
  defaultDesignId: string | undefined,
  designIds: readonly string[] | undefined,
): Record<string, string> {
  if (board.kind !== "builtin") {
    return {};
  }

  if (board.id === "identity-comparison") {
    const left = designIds?.[0] ?? defaultDesignId;
    const right = designIds?.[1];
    if (left && right && left !== right) {
      return { designs: `${left},${right}` };
    }
    if (left) {
      return { designs: left };
    }
    return {};
  }

  if (
    board.id === "brand-theme" ||
    board.id === "contact-sheet" ||
    board.id === "safe-area" ||
    board.id === "app-mockup"
  ) {
    return defaultDesignId ? { design: defaultDesignId } : {};
  }

  return defaultDesignId ? { design: defaultDesignId } : {};
}

export function BoardsPage({
  boards,
  defaultDesignId,
  designIds,
}: BoardsPageProps) {
  return (
    <Layout
      title="Boards"
      subtitle="Contact sheets, brand themes, and project boards — open a card for the full sheet"
      breadcrumbs={[{ label: "Boards" }]}
    >
      {boards.length === 0 ? (
        <EmptyState message="No boards available." />
      ) : (
        <div class="board-grid">
          {boards.map((board) => {
            const query = queryForBoard(board, defaultDesignId, designIds);
            const href = boardPath(board.id, query);
            const hint =
              board.id === "identity-comparison"
                ? query.designs
                  ? `?designs=${query.designs}`
                  : "needs ?designs=a,b"
                : query.design
                  ? `?design=${query.design}`
                  : "";
            return (
              <a key={board.id} class="board-card" href={href}>
                <span
                  class={`badge ${board.kind === "builtin" ? "" : "badge-muted"} board-kind`}
                >
                  {board.kind === "builtin" ? "Built-in" : "Project"}
                </span>
                <strong>{board.title}</strong>
                <span class="design-card-meta">
                  <code>{board.id}</code>
                  {hint ? ` · ${hint}` : null}
                  {board.sourcePath ? ` · ${board.sourcePath}` : null}
                </span>
              </a>
            );
          })}
        </div>
      )}
      <p class="compare-meta">
        Board pages render the entire sheet (fit width or actual size). Return to{" "}
        <a href={boardsPath()}>/boards</a>.
      </p>
    </Layout>
  );
}
