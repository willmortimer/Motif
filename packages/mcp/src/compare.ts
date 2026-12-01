import { fetchServiceBytes, toolPayload } from "./service.ts";

export interface CompareArtifactsArgs {
  leftArtifactId: string;
  rightArtifactId: string;
}

/**
 * Name two artifact ids. Does not invent a preference or visual winner.
 */
export async function compareArtifacts(args: CompareArtifactsArgs) {
  const left = args.leftArtifactId.trim();
  const right = args.rightArtifactId.trim();
  if (left.length === 0 || right.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "compare_artifacts requires leftArtifactId and rightArtifactId",
      },
      true,
    );
  }

  const leftMeta = await artifactMeta(left);
  const rightMeta = await artifactMeta(right);
  if (!leftMeta.ok) {
    return toolPayload(
      {
        ok: false,
        code: leftMeta.code,
        error: leftMeta.error,
        leftArtifactId: left,
        rightArtifactId: right,
      },
      true,
    );
  }
  if (!rightMeta.ok) {
    return toolPayload(
      {
        ok: false,
        code: rightMeta.code,
        error: rightMeta.error,
        leftArtifactId: left,
        rightArtifactId: right,
      },
      true,
    );
  }

  return toolPayload({
    ok: true,
    leftArtifactId: left,
    rightArtifactId: right,
    left: leftMeta.meta,
    right: rightMeta.meta,
    preference: null,
  });
}

async function artifactMeta(artifactId: string) {
  const result = await fetchServiceBytes(
    `/api/v1/artifacts/${encodeURIComponent(artifactId)}`,
  );
  if (!result.ok) {
    return result;
  }
  return {
    ok: true as const,
    meta: {
      artifactId,
      mediaType: result.mediaType,
      bytes: result.bytes.byteLength,
    },
  };
}
