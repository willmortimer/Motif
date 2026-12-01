/**
 * node-canvas draw surface for canvas-2d designs.
 * This module does not import @motif/renderer.
 */
const { createCanvas } = require("canvas");

function runCanvas2dDraw(draw, width, height, pixelRatio) {
  const ratio = typeof pixelRatio === "number" ? pixelRatio : 1;
  const canvas = createCanvas(
    Math.max(1, Math.round(width * ratio)),
    Math.max(1, Math.round(height * ratio)),
  );
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  draw(ctx, { width, height });
  return new Uint8Array(canvas.toBuffer("image/png"));
}

module.exports = { runCanvas2dDraw };
