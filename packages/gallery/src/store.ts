import { create } from "zustand";

import type { FitMode } from "./artboard/types.ts";
import type { GalleryArgValue } from "./types.ts";

export type DesignWorkspaceTab = "design" | "construct" | "inspect" | "evaluate";

export type CompareChoice = "left" | "right";

type ArgOverrideMap = Record<string, GalleryArgValue>;

interface ArgDraftHistory {
  readonly past: readonly ArgOverrideMap[];
  readonly future: readonly ArgOverrideMap[];
}

export interface ComparePreferenceRecord {
  left: string;
  right: string;
  choice: CompareChoice;
  createdAt?: string;
}

/**
 * Gallery chrome selection + viewport pan/zoom for the artboard.
 */
export interface GalleryViewportState {
  designId: string | null;
  variantId: string | null;
  workspaceTab: DesignWorkspaceTab;
  selectedConstructionNodeId: string | null;
  hiddenConstructionNodeIds: readonly string[];
  constructionIsolated: boolean;
  argOverridesBySelector: Readonly<Record<string, Record<string, GalleryArgValue>>>;
  argDraftHistoryBySelector: Readonly<Record<string, ArgDraftHistory>>;
  zoom: number;
  panX: number;
  panY: number;
  fitMode: FitMode;
  guidesH: readonly number[];
  guidesV: readonly number[];
  comparePreferences: readonly ComparePreferenceRecord[];
  setSelection: (designId: string | null, variantId: string | null) => void;
  setWorkspaceTab: (tab: DesignWorkspaceTab) => void;
  setSelectedConstructionNodeId: (nodeId: string | null) => void;
  toggleHiddenConstructionNode: (nodeId: string) => void;
  setConstructionIsolated: (isolated: boolean) => void;
  setArgOverride: (
    selector: string,
    key: string,
    value: GalleryArgValue,
  ) => void;
  pushArgDraft: (
    selector: string,
    key: string,
    value: GalleryArgValue,
  ) => void;
  undoArgDraft: (selector: string) => void;
  redoArgDraft: (selector: string) => void;
  setZoom: (zoom: number) => void;
  setPan: (panX: number, panY: number) => void;
  setFitMode: (fitMode: FitMode) => void;
  setGuides: (horizontal: readonly number[], vertical: readonly number[]) => void;
  hydrateComparePreferences: (records: readonly ComparePreferenceRecord[]) => void;
  recordComparePreference: (
    left: string,
    right: string,
    choice: CompareChoice,
  ) => void;
  resetViewport: () => void;
}

const defaultViewport = {
  zoom: 1,
  panX: 0,
  panY: 0,
  fitMode: "canvas" as const,
  guidesH: [] as const,
  guidesV: [] as const,
};

const DEFAULT_MOTIF_SERVICE_URL = "http://127.0.0.1:4781";

const MAX_ARG_DRAFT_HISTORY = 50;

function snapshotArgOverrides(
  overrides: Record<string, GalleryArgValue> | undefined,
): ArgOverrideMap {
  return { ...(overrides ?? {}) };
}

function emptyArgDraftHistory(): ArgDraftHistory {
  return { past: [], future: [] };
}

type ComparePreferencesResponse = {
  schemaVersion?: number;
  preferences?: ComparePreferenceRecord[];
};

function preferencesUrl(): string {
  const envRecord =
    typeof import.meta !== "undefined" && typeof import.meta.env === "object"
      ? (import.meta.env as Record<string, string | undefined>)
      : undefined;
  const fromEnv = envRecord?.MOTIF_SERVICE_URL;
  if (fromEnv !== undefined && fromEnv.trim().length > 0) {
    return `${fromEnv.replace(/\/$/, "")}/api/v1/preferences`;
  }
  if (typeof window !== "undefined") {
    return "/api/v1/preferences";
  }
  return `${DEFAULT_MOTIF_SERVICE_URL}/api/v1/preferences`;
}

function parseComparePreferencesResponse(
  body: unknown,
): readonly ComparePreferenceRecord[] | undefined {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }
  const record = body as ComparePreferencesResponse;
  if (!Array.isArray(record.preferences)) {
    return undefined;
  }
  return record.preferences.filter(
    (entry): entry is ComparePreferenceRecord =>
      typeof entry === "object" &&
      entry !== null &&
      typeof entry.left === "string" &&
      typeof entry.right === "string" &&
      (entry.choice === "left" || entry.choice === "right"),
  );
}

export async function loadComparePreferencesFromService(): Promise<void> {
  const hydrate = useGalleryViewport.getState().hydrateComparePreferences;
  try {
    const response = await fetch(preferencesUrl());
    if (!response.ok) {
      return;
    }
    const body: unknown = await response.json();
    const preferences = parseComparePreferencesResponse(body);
    if (preferences !== undefined) {
      hydrate(preferences);
    }
  } catch {
    // Keep any in-memory records when the service is unreachable.
  }
}

export const useGalleryViewport = create<GalleryViewportState>((set) => ({
  designId: null,
  variantId: null,
  workspaceTab: "design",
  selectedConstructionNodeId: null,
  hiddenConstructionNodeIds: [],
  constructionIsolated: false,
  argOverridesBySelector: {},
  argDraftHistoryBySelector: {},
  comparePreferences: [],
  ...defaultViewport,
  setSelection: (designId, variantId) =>
    set((state) => {
      const selectionChanged =
        state.designId !== designId || state.variantId !== variantId;
      return {
        designId,
        variantId,
        ...(selectionChanged
          ? {
              selectedConstructionNodeId: null,
              hiddenConstructionNodeIds: [],
              constructionIsolated: false,
            }
          : {}),
      };
    }),
  setWorkspaceTab: (workspaceTab) => set({ workspaceTab }),
  setSelectedConstructionNodeId: (selectedConstructionNodeId) =>
    set({ selectedConstructionNodeId }),
  toggleHiddenConstructionNode: (nodeId) =>
    set((state) => {
      const hidden = state.hiddenConstructionNodeIds;
      const isHidden = hidden.includes(nodeId);
      const nextHidden = isHidden
        ? hidden.filter((id) => id !== nodeId)
        : [...hidden, nodeId];
      const selectedConstructionNodeId =
        !isHidden && state.selectedConstructionNodeId === nodeId
          ? null
          : state.selectedConstructionNodeId;
      return {
        hiddenConstructionNodeIds: nextHidden,
        selectedConstructionNodeId,
      };
    }),
  setConstructionIsolated: (constructionIsolated) => set({ constructionIsolated }),
  setArgOverride: (selector, key, value) =>
    set((state) => {
      const prior = state.argOverridesBySelector[selector] ?? {};
      return {
        argOverridesBySelector: {
          ...state.argOverridesBySelector,
          [selector]: { ...prior, [key]: value },
        },
      };
    }),
  pushArgDraft: (selector, key, value) =>
    set((state) => {
      const prior = state.argOverridesBySelector[selector] ?? {};
      const history =
        state.argDraftHistoryBySelector[selector] ?? emptyArgDraftHistory();
      const past = [...history.past, snapshotArgOverrides(prior)].slice(
        -MAX_ARG_DRAFT_HISTORY,
      );
      const nextOverrides = { ...prior, [key]: value };
      return {
        argOverridesBySelector: {
          ...state.argOverridesBySelector,
          [selector]: nextOverrides,
        },
        argDraftHistoryBySelector: {
          ...state.argDraftHistoryBySelector,
          [selector]: { past, future: [] },
        },
      };
    }),
  undoArgDraft: (selector) =>
    set((state) => {
      const history =
        state.argDraftHistoryBySelector[selector] ?? emptyArgDraftHistory();
      if (history.past.length === 0) {
        return state;
      }
      const past = [...history.past];
      const previous = past.pop()!;
      const current = snapshotArgOverrides(
        state.argOverridesBySelector[selector],
      );
      const future = [current, ...history.future].slice(0, MAX_ARG_DRAFT_HISTORY);
      const nextOverrides =
        Object.keys(previous).length === 0 ? undefined : previous;
      const argOverridesBySelector = { ...state.argOverridesBySelector };
      if (nextOverrides === undefined) {
        delete argOverridesBySelector[selector];
      } else {
        argOverridesBySelector[selector] = previous;
      }
      return {
        argOverridesBySelector,
        argDraftHistoryBySelector: {
          ...state.argDraftHistoryBySelector,
          [selector]: { past, future },
        },
      };
    }),
  redoArgDraft: (selector) =>
    set((state) => {
      const history =
        state.argDraftHistoryBySelector[selector] ?? emptyArgDraftHistory();
      if (history.future.length === 0) {
        return state;
      }
      const future = [...history.future];
      const next = future.shift()!;
      const current = snapshotArgOverrides(
        state.argOverridesBySelector[selector],
      );
      const past = [...history.past, current].slice(-MAX_ARG_DRAFT_HISTORY);
      const argOverridesBySelector = { ...state.argOverridesBySelector };
      if (Object.keys(next).length === 0) {
        delete argOverridesBySelector[selector];
      } else {
        argOverridesBySelector[selector] = next;
      }
      return {
        argOverridesBySelector,
        argDraftHistoryBySelector: {
          ...state.argDraftHistoryBySelector,
          [selector]: { past, future },
        },
      };
    }),
  setZoom: (zoom) => set({ zoom }),
  setPan: (panX, panY) => set({ panX, panY }),
  setFitMode: (fitMode) => set({ fitMode }),
  setGuides: (guidesH, guidesV) => set({ guidesH, guidesV }),
  hydrateComparePreferences: (records) =>
    set((state) => ({
      comparePreferences:
        state.comparePreferences.length === 0
          ? records
          : state.comparePreferences,
    })),
  recordComparePreference: (left, right, choice) => {
    void (async () => {
      try {
        const response = await fetch(preferencesUrl(), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ left, right, choice }),
        });
        if (response.ok) {
          const body: unknown = await response.json();
          const preferences = parseComparePreferencesResponse(body);
          if (preferences !== undefined) {
            set({ comparePreferences: preferences });
            return;
          }
        }
      } catch {
        // Fall back to session-only storage below.
      }
      set((state) => ({
        comparePreferences: [...state.comparePreferences, { left, right, choice }],
      }));
    })();
  },
  resetViewport: () => set(defaultViewport),
}));