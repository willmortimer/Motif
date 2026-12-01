import path from "node:path";

import {
  fetchServiceBytes,
  postServiceJson,
  toolPayload,
  toolPayloadWithImage,
} from "./service.ts";

/**
 * POST /api/v1/boards/render and return the published SVG artifact.
 */
export async function renderBoardViaService(args: {
  root?: string;
  boardId: string;
  design?: string;
  designs?: string;
}) {
  const projectRoot = path.resolve(args.root ?? process.cwd());
  const params = new URLSearchParams();
  if (args.design !== undefined) {
    params.set("design", args.design);
  }
  if (args.designs !== undefined) {
    params.set("designs", args.designs);
  }
  const selector = params.toString();
  const body: Record<string, unknown> = {
    projectRoot,
    boardId: args.boardId,
  };
  if (selector.length > 0) {
    body.selector = selector;
  }

  const posted = await postServiceJson("/api/v1/boards/render", body);
  if (!posted.ok) {
    return toolPayload(
      {
        ok: false,
        code: posted.code,
        error: posted.error,
        operation: "board.render",
      },
      true,
    );
  }

  const data = posted.data;
  const record =
    data !== null && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};
  const sha256 = record.sha256;
  if (typeof sha256 !== "string" || sha256.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "board.render returned no sha256",
        operation: "board.render",
      },
      true,
    );
  }

  const bytesResult = await fetchServiceBytes(
    `/api/v1/artifacts/${encodeURIComponent(sha256)}`,
  );
  if (!bytesResult.ok) {
    return toolPayload(
      {
        ok: false,
        code: bytesResult.code,
        error: bytesResult.error,
        operation: "board.render",
        sha256,
      },
      true,
    );
  }

  const payload = {
    ok: true,
    operation: "board.render",
    boardId: args.boardId,
    sha256,
    mediaType: record.mediaType ?? "image/svg+xml",
  };

  if (bytesResult.mediaType.includes("svg")) {
    return toolPayloadWithImage(payload, {
      data: Buffer.from(bytesResult.bytes).toString("base64"),
      mimeType: bytesResult.mediaType,
    });
  }

  return toolPayload(payload);
}

export interface ExportRecipeArgs {
  root?: string;
  recipe: string;
  selector: string;
}

/**
 * POST /api/v1/recipes/export. Publishes the recipe bundle via the service.
 */
export async function exportRecipeViaService(args: ExportRecipeArgs) {
  const recipe = args.recipe.trim();
  const selector = args.selector.trim();
  if (recipe.length === 0 || selector.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "export_recipe requires recipe and selector",
      },
      true,
    );
  }

  const projectRoot = path.resolve(args.root ?? process.cwd());
  const result = await postServiceJson("/api/v1/recipes/export", {
    projectRoot,
    recipe,
    selector,
  });
  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
        operation: "recipe.export",
      },
      true,
    );
  }
  return toolPayload({
    ok: true,
    operation: "recipe.export",
    ...(result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : { result: result.data }),
  });
}