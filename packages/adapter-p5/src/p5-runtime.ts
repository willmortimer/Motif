import { createRequire } from "node:module";

import type { Canvas } from "canvas";

const require = createRequire(import.meta.url);

function createNodeCanvas(width: number, height: number): Canvas {
  const { createCanvas } = require("canvas") as typeof import("canvas");
  return createCanvas(width, height);
}

export interface P5SketchSurface {
  readonly width: number;
  readonly height: number;
  readonly TWO_PI: number;
  readonly HSB: number;
  setup?: () => void;
  draw?: () => void;
  createCanvas(width: number, height: number): void;
  background(
    grayOrHue: number,
    saturation?: number,
    brightness?: number,
    alpha?: number,
  ): void;
  colorMode(mode: string | number, a?: number, b?: number, c?: number, d?: number): void;
  fill(
    grayOrHue: number,
    saturation?: number,
    brightness?: number,
    alpha?: number,
  ): void;
  noStroke(): void;
  circle(x: number, y: number, diameter: number): void;
  random(max?: number): number;
  randomSeed(seed: number): void;
  noiseSeed(seed: number): void;
  noLoop(): void;
}

class Mulberry32 {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

class P5NodeRuntime implements P5SketchSurface {
  readonly TWO_PI = Math.PI * 2;
  readonly HSB = 1;
  width = 0;
  height = 0;
  setup?: () => void;
  draw?: () => void;

  private canvas?: Canvas;
  private ctx?: CanvasRenderingContext2D;
  private randomState = new Mulberry32(0);
  private colorModeName: "rgb" | "hsb" = "rgb";
  private colorMax: [number, number, number, number] = [255, 255, 255, 255];

  createCanvas(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.canvas = createNodeCanvas(width, height);
    this.ctx = this.canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
  }

  colorMode(mode: string | number, a = 255, b = 255, c = 255, d = 255): void {
    const modeName = typeof mode === "number"
      ? (mode === this.HSB ? "hsb" : "rgb")
      : mode.toLowerCase();
    this.colorModeName = modeName === "hsb" ? "hsb" : "rgb";
    this.colorMax = [a, b, c, d];
  }

  background(
    grayOrHue: number,
    saturation = 0,
    brightness = 0,
    alpha = 255,
  ): void {
    this.applyFill(grayOrHue, saturation, brightness, alpha);
    this.ctx?.fillRect(0, 0, this.width, this.height);
  }

  fill(
    grayOrHue: number,
    saturation = 0,
    brightness = 0,
    alpha = 255,
  ): void {
    this.applyFill(grayOrHue, saturation, brightness, alpha);
  }

  noStroke(): void {
    if (this.ctx) {
      this.ctx.lineWidth = 0;
    }
  }

  circle(x: number, y: number, diameter: number): void {
    if (!this.ctx) {
      return;
    }
    this.ctx.beginPath();
    this.ctx.arc(x, y, diameter / 2, 0, this.TWO_PI);
    this.ctx.fill();
  }

  random(max = 1): number {
    return this.randomState.next() * max;
  }

  randomSeed(seed: number): void {
    this.randomState = new Mulberry32(seed);
  }

  noiseSeed(seed: number): void {
    this.randomSeed(seed);
  }

  noLoop(): void {
    // Single-frame sketches only in v0.
  }

  toPng(): Uint8Array {
    if (!this.canvas) {
      throw new Error("p5 sketch did not call createCanvas()");
    }
    return new Uint8Array(this.canvas.toBuffer("image/png"));
  }

  private applyFill(
    grayOrHue: number,
    saturation: number,
    brightness: number,
    alpha: number,
  ): void {
    if (!this.ctx) {
      return;
    }

    if (this.colorModeName === "hsb") {
      const hue = (grayOrHue / this.colorMax[0]) * 360;
      const sat = (saturation / this.colorMax[1]) * 100;
      const light = (brightness / this.colorMax[2]) * 100;
      const opacity = alpha / this.colorMax[3];
      this.ctx.fillStyle = `hsla(${hue}, ${sat}%, ${light}%, ${opacity})`;
      return;
    }

    const opacity = alpha / this.colorMax[3];
    this.ctx.fillStyle = `rgba(${grayOrHue}, ${saturation}, ${brightness}, ${opacity})`;
  }
}

export type P5Sketch = (p: P5SketchSurface) => void;

/**
 * Run a p5-style sketch headlessly and return PNG bytes from its canvas.
 */
export function runP5Sketch(
  sketch: P5Sketch,
  width: number,
  height: number,
  seed: number,
): Uint8Array {
  const runtime = new P5NodeRuntime();
  sketch(runtime);

  runtime.createCanvas(width, height);
  runtime.randomSeed(seed);
  runtime.noiseSeed(seed);
  runtime.setup?.();
  runtime.draw?.();

  return runtime.toPng();
}
