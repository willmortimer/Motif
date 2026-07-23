import type { GalleryItem } from "./types.ts";

export interface MotifBridge {
  list(): Promise<GalleryItem[]>;
  select(selector: string): Promise<void>;
  compare(left: string, right: string): Promise<void>;
  current(): GalleryItem | null;
}

declare global {
  interface Window {
    __motif?: MotifBridge;
  }
}

export function installMotifBridge(bridge: MotifBridge): void {
  window.__motif = bridge;
}

export function uninstallMotifBridge(): void {
  delete window.__motif;
}
