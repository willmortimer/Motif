declare module "paper-jsdom" {
  // paper-jsdom re-exports the Paper.js API for Node (jsdom SVG I/O).
  // Types mirror the `paper` package shape used at runtime.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const paper: any;
  export default paper;
}
