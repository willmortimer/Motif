#!/usr/bin/env node
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const cliMain = require.resolve("@motif/cli");
const cliRoot = dirname(dirname(cliMain));
const cliBin = join(cliRoot, "bin", "motif.mjs");

await import(pathToFileURL(cliBin).href);
