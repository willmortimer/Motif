import type { AdapterReference } from "@motif/core";

export function adapterToId(adapter: AdapterReference): string {
  return typeof adapter === "string" ? adapter : adapter.id;
}
