/// <reference types="vite/client" />

interface ImportMetaHot {
  on(event: "motif:designs-changed", callback: () => void): void;
  off(event: "motif:designs-changed", callback: () => void): void;
}

interface ImportMeta {
  readonly hot?: ImportMetaHot;
}
