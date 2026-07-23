import { startMotifMcpServer } from "./index.ts";

const rootIndex = process.argv.indexOf("--root");
const root =
  rootIndex !== -1 && process.argv[rootIndex + 1]
    ? process.argv[rootIndex + 1]
    : process.env.MOTIF_ROOT;

await startMotifMcpServer(
  root !== undefined && root.length > 0 ? { root } : {},
);
