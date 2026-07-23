import type { MotifConfig } from "@motif/core";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  interopDefault: true,
});

export async function loadConfigFile(
  configPath: string,
): Promise<MotifConfig> {
  const loaded = await jiti.import(configPath);
  const config = (loaded as { default?: MotifConfig }).default ?? loaded;

  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error(
      `Motif config at ${configPath} must export a configuration object.`,
    );
  }

  return config as MotifConfig;
}

export function emptyConfig(): MotifConfig {
  return {};
}
