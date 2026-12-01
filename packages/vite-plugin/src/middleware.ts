import type { IncomingMessage, ServerResponse } from "node:http";

import type { MotifProject } from "@motif/project";

import { buildDesignsResponse, renderDesignVariant } from "./api.ts";
import { renderBoardSvg, type BoardQuery } from "./boards.ts";
import { renderBoardViaMotifService } from "./service-board.ts";

export interface MotifApiContext {
  getProject: () => Promise<MotifProject>;
  invalidate: () => void;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function sendText(
  res: ServerResponse,
  status: number,
  body: string,
  contentType: string,
): void {
  res.statusCode = status;
  res.setHeader("Content-Type", contentType);
  res.end(body);
}

function parseBoardPath(pathname: string): string | null {
  const prefix = "/api/board/";
  if (!pathname.startsWith(prefix) || !pathname.endsWith(".svg")) {
    return null;
  }

  const boardId = decodeURIComponent(
    pathname.slice(prefix.length, -".svg".length),
  );
  return boardId.length > 0 ? boardId : null;
}

function parseRenderPath(pathname: string): { designId: string; variantId: string } | null {
  const prefix = "/api/render/";
  if (!pathname.startsWith(prefix) || !pathname.endsWith(".svg")) {
    return null;
  }

  const inner = decodeURIComponent(pathname.slice(prefix.length, -".svg".length));
  const slashIndex = inner.indexOf("/");
  if (slashIndex === -1) {
    return null;
  }

  const designId = inner.slice(0, slashIndex);
  const variantId = inner.slice(slashIndex + 1);
  if (designId.length === 0 || variantId.length === 0) {
    return null;
  }

  return { designId, variantId };
}

function isServiceUnreachable(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const code = (error as NodeJS.ErrnoException).code;
  return (
    code === "ECONNREFUSED" ||
    code === "ECONNRESET" ||
    code === "ENOTFOUND" ||
    error.message.includes("ECONNREFUSED")
  );
}

function readBoardQuery(url: URL): BoardQuery {
  const query: BoardQuery = {};
  const design = url.searchParams.get("design");
  if (design !== null) {
    query.design = design;
  }
  const designs = url.searchParams.get("designs");
  if (designs !== null) {
    query.designs = designs;
  }
  return query;
}

export function createMotifApiMiddleware(
  context: MotifApiContext,
): (req: IncomingMessage, res: ServerResponse, next: () => void) => void {
  return (req, res, next) => {
    const method = req.method ?? "GET";
    const url = new URL(req.url ?? "/", "http://motif.local");

    if (method === "GET" && url.pathname === "/api/designs") {
      void (async () => {
        try {
          const project = await context.getProject();
          sendJson(res, 200, buildDesignsResponse(project));
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          sendJson(res, 500, { ok: false, error: message });
        }
      })();
      return;
    }

    const boardId = parseBoardPath(url.pathname);
    if (method === "GET" && boardId !== null) {
      void (async () => {
        try {
          const project = await context.getProject();
          const query = readBoardQuery(url);
          try {
            const { svg, sha256 } = await renderBoardViaMotifService(
              project.root,
              boardId,
              query,
            );
            res.setHeader("Motif-Artifact-Sha256", sha256);
            sendText(res, 200, svg, "image/svg+xml; charset=utf-8");
          } catch (error) {
            if (!isServiceUnreachable(error)) {
              throw error;
            }
            const svg = await renderBoardSvg(project, boardId, query);
            sendText(res, 200, svg, "image/svg+xml; charset=utf-8");
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const status =
            message.includes("not found") ? 404 : message.includes("requires") ? 400 : 500;
          sendJson(res, status, { ok: false, error: message });
        }
      })();
      return;
    }

    const renderTarget = parseRenderPath(url.pathname);
    if (method === "GET" && renderTarget !== null) {
      void (async () => {
        try {
          const project = await context.getProject();
          const rendered = renderDesignVariant(
            project,
            renderTarget.designId,
            renderTarget.variantId,
          );
          sendText(res, 200, rendered.svg, "image/svg+xml; charset=utf-8");
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const status = message.includes("not found") ? 404 : 500;
          sendJson(res, status, { ok: false, error: message });
        }
      })();
      return;
    }

    next();
  };
}
