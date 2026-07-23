import { hasAdapter } from "@motif/renderer";

import { STORYBOOK_CSF_ADAPTER_ID } from "./ids.ts";

/**
 * Ensure the CSF-simple Storybook adapter is available.
 * The handler is pre-registered in `@motif/renderer` so jiti-loaded designs
 * share the same registry as the CLI (side-effect registration is a no-op).
 */
export function registerStorybookAdapters(): void {
  if (!hasAdapter(STORYBOOK_CSF_ADAPTER_ID)) {
    throw new Error(
      `Expected adapter "${STORYBOOK_CSF_ADAPTER_ID}" to be registered in @motif/renderer`,
    );
  }
}
