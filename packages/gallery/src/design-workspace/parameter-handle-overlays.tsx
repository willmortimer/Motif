import type { ArtboardOverlayAnchor } from "../artboard/ArtboardViewport.tsx";
import type { DesignWorkspaceTab } from "../store.ts";
import type {
  GalleryArgValue,
  GalleryConstructionNode,
} from "../types.ts";
import { ConstructionParameterHandle } from "./ConstructionParameterHandle.tsx";
import { declaredRadiusParameterKeys } from "./radius-parameters.ts";

export interface BuildParameterHandleOverlaysInput {
  readonly workspaceTab: DesignWorkspaceTab;
  readonly selector: string;
  readonly selectedNode: GalleryConstructionNode | undefined;
  readonly baseArgs: Readonly<Record<string, GalleryArgValue>>;
  readonly resolvedArgs: Readonly<Record<string, GalleryArgValue>>;
}

export function buildParameterHandleOverlays(
  input: BuildParameterHandleOverlaysInput,
): readonly ArtboardOverlayAnchor[] {
  if (input.workspaceTab !== "construct") {
    return [];
  }
  const bounds = input.selectedNode?.bounds;
  if (!bounds) {
    return [];
  }
  const keys = declaredRadiusParameterKeys(input.baseArgs);
  if (keys.length === 0) {
    return [];
  }

  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;

  return keys.map((parameterKey) => {
    const value = input.resolvedArgs[parameterKey];
    const radius = typeof value === "number" ? value : 0;
    return {
      id: `parameter-handle-${parameterKey}`,
      worldX: centerX + radius,
      worldY: centerY,
      interactive: true,
      node: (
        <ConstructionParameterHandle
          parameterKey={parameterKey}
          selector={input.selector}
          centerX={centerX}
          centerY={centerY}
          bounds={bounds}
        />
      ),
    } satisfies ArtboardOverlayAnchor;
  });
}