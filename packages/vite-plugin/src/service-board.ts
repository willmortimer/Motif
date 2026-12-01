import http from "node:http";

import type { BoardQuery } from "./boards.ts";

const DEFAULT_SERVICE_ORIGIN =
  process.env.MOTIF_SERVICE_URL?.replace(/\/$/, "") ?? "http://127.0.0.1:4781";

export interface BoardRenderServiceResult {
  svg: string;
  sha256: string;
}

function boardSelector(query: BoardQuery): string | undefined {
  const params = new URLSearchParams();
  if (query.design !== undefined) {
    params.set("design", query.design);
  }
  if (query.designs !== undefined) {
    params.set("designs", query.designs);
  }
  const value = params.toString();
  return value.length > 0 ? value : undefined;
}

export async function renderBoardViaMotifService(
  projectRoot: string,
  boardId: string,
  query: BoardQuery = {},
  serviceOrigin: string = DEFAULT_SERVICE_ORIGIN,
): Promise<BoardRenderServiceResult> {
  const selector = boardSelector(query);
  const body = JSON.stringify({
    projectRoot,
    boardId,
    ...(selector !== undefined ? { selector } : {}),
  });
  const rendered = await postJson<{
    ok?: boolean;
    sha256?: string;
    error?: string;
    detail?: { error?: string };
  }>(`${serviceOrigin}/api/v1/boards/render`, body);

  if (rendered.ok !== true || typeof rendered.sha256 !== "string") {
    const detail =
      typeof rendered.detail?.error === "string"
        ? rendered.detail.error
        : typeof rendered.error === "string"
          ? rendered.error
          : "board render failed";
    throw new Error(detail);
  }

  const bytes = await getBytes(
    `${serviceOrigin}/api/v1/artifacts/${encodeURIComponent(rendered.sha256)}`,
  );
  return {
    svg: bytes.toString("utf8"),
    sha256: rendered.sha256,
  };
}

function postJson<T>(url: string, body: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const req = http.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: `${target.pathname}${target.search}`,
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          if ((res.statusCode ?? 0) >= 400) {
            reject(new Error(raw || `board render failed (${res.statusCode ?? 0})`));
            return;
          }
          try {
            resolve(JSON.parse(raw) as T);
          } catch {
            reject(new Error(raw || `board render failed (${res.statusCode ?? 0})`));
          }
        });
      },
    );
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

function getBytes(url: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const req = http.get(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: `${target.pathname}${target.search}`,
      },
      (res) => {
        if ((res.statusCode ?? 0) >= 400) {
          reject(new Error(`artifact fetch failed (${res.statusCode ?? 0})`));
          res.resume();
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => resolve(Buffer.concat(chunks)));
      },
    );
    req.on("error", reject);
  });
}