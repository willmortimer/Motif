import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:4192",
    ...devices["Desktop Chrome"],
  },
  webServer: [
    {
      command: "pnpm exec motif serve",
      cwd: "examples/logo-reconstruction",
      url: "http://127.0.0.1:4781/api/v1/health",
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: "pnpm exec motif dev --host 127.0.0.1 --port 4192",
      cwd: "examples/logo-reconstruction",
      url: "http://127.0.0.1:4192/design/kage-mark/default",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});