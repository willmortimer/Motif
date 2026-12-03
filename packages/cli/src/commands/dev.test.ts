import { spawn, type ChildProcess } from "node:child_process";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  shouldSignalSpawnedDevService,
  shutdownSpawnedDevService,
  stopStartedService,
} from "./dev.ts";

describe("shutdownSpawnedDevService", () => {
  it("does not signal a reused service", async () => {
    const stopChild = vi.fn(async () => {});
    await shutdownSpawnedDevService(false, undefined, stopChild);
    expect(stopChild).not.toHaveBeenCalled();
    expect(shouldSignalSpawnedDevService(false, undefined)).toBe(false);
  });

  it("signals and waits for a spawned service child", async () => {
    const stopChild = vi.fn(async () => {});
    const child = {} as ChildProcess;
    await shutdownSpawnedDevService(true, child, stopChild);
    expect(stopChild).toHaveBeenCalledOnce();
    expect(stopChild).toHaveBeenCalledWith(child);
    expect(shouldSignalSpawnedDevService(true, child)).toBe(true);
  });
});

describe("stopStartedService", () => {
  const children: ChildProcess[] = [];

  afterEach(() => {
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
      }
    }
    children.length = 0;
  });

  it("waits for the child to exit after SIGTERM", async () => {
    const child = spawn(
      process.execPath,
      ["-e", "setInterval(() => {}, 1_000)"],
      { stdio: "ignore" },
    );
    children.push(child);

    await stopStartedService(child, { graceMs: 5_000 });

    expect(child.exitCode !== null || child.signalCode !== null).toBe(true);
  });
});