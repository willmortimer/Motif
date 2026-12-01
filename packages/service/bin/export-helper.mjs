#!/usr/bin/env node
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

await import("tsx/esm");
await import(pathToFileURL(resolve(here, "../src/export-helper.ts")).href);
