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
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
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
              <a
                key={board.id}
                className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface p-[18px] transition-[border-color,transform,box-shadow] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-chrome"
                href={href}
              >
                <span
                  className={[
                    "inline-flex items-center self-start rounded-full px-2 py-0.5 text-[0.72rem] font-semibold tracking-wide",
                    board.kind === "builtin"
                      ? "bg-accent-soft text-accent-text"
                      : "bg-white/6 text-paper-muted",
                  ].join(" ")}
                >
                  {board.kind === "builtin" ? "Built-in" : "Project"}
                </span>
                <strong className="font-display">{board.title}</strong>
                <span className="text-[0.85rem] text-paper-muted">
                  <code>{board.id}</code>
                  {hint ? ` · ${hint}` : null}
                  {board.sourcePath ? ` · ${board.sourcePath}` : null}
                </span>
              </a>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-[0.875rem] text-paper-muted">
        Board pages render the entire sheet (fit width or actual size). Return to{" "}
        <a href={boardsPath()}>/boards</a>.
      </p>
    </Layout>
  );
}
