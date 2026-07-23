/**
 * Agent CLI exit categories (see docs/07_AGENT_CLI_AND_PROTOCOL.md).
 *
 *  0  success
 *  2  invalid CLI usage
 *  3  project configuration error
 *  4  design discovery error
 *  5  render failure
 *  6  validation failure
 *  7  export failure
 *  8  browser unavailable
 *  9  policy or security violation
 * 10  cache corruption
 */
export const ExitCode = {
  Ok: 0,
  Usage: 2,
  Config: 3,
  DesignDiscovery: 4,
  Render: 5,
  Validation: 6,
  Export: 7,
  BrowserUnavailable: 8,
  Policy: 9,
  CacheCorrupt: 10,
} as const;

export type ExitCode = (typeof ExitCode)[keyof typeof ExitCode];
