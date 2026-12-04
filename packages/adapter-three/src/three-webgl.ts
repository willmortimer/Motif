import { createRequire } from "node:module";

import {
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
  type Camera,
} from "three";

export type ThreeWebglSceneFn = (scene: {
  scene: Scene;
  camera: Camera;
  width: number;
  height: number;
}) => void;

const require = createRequire(import.meta.url);

function createNodeCanvas(width: number, height: number) {
  const { createCanvas } = require("canvas") as typeof import("canvas");
  return createCanvas(width, height);
}

function createWebglCanvas(width: number, height: number) {
  const canvas = createNodeCanvas(width, height);
  const context = (canvas as unknown as {
    getContext(contextId: "webgl" | "experimental-webgl", options?: {
      preserveDrawingBuffer?: boolean;
    }): WebGLRenderingContext | null;
  }).getContext("webgl", { preserveDrawingBuffer: true }) ??
    (canvas as unknown as {
      getContext(contextId: "experimental-webgl", options?: {
        preserveDrawingBuffer?: boolean;
      }): WebGLRenderingContext | null;
    }).getContext("experimental-webgl", { preserveDrawingBuffer: true });

  if (!context) {
    return undefined;
  }

  return { canvas, context };
}

export function isWebglAvailable(): boolean {
  const surface = createWebglCanvas(1, 1);
  return surface !== undefined;
}

/**
 * Render a Three.js scene through WebGLRenderer and return PNG bytes.
 */
export function runThreeWebglScene(
  build: ThreeWebglSceneFn,
  width: number,
  height: number,
): Uint8Array {
  const surface = createWebglCanvas(width, height);
  if (!surface) {
    throw new Error("WebGL is not available in this environment");
  }

  const { canvas, context } = surface;
  const renderer = new WebGLRenderer({
    canvas: canvas as unknown as HTMLCanvasElement,
    context: context as unknown as WebGLRenderingContext,
    antialias: false,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(width, height, false);

  const scene = new Scene();
  scene.background = new Color("#111111");
  const camera = new OrthographicCamera(
    width / -2,
    width / 2,
    height / 2,
    height / -2,
    0.1,
    1000,
  );
  camera.position.set(0, 0, 120);
  camera.lookAt(0, 0, 0);

  build({ scene, camera, width, height });
  renderer.render(scene, camera);
  renderer.dispose();

  return new Uint8Array(canvas.toBuffer("image/png"));
}

export function defaultCubeWebglScene({
  scene,
  hue,
}: {
  scene: Scene;
  hue: number;
}): void {
  const geometry = new BoxGeometry(48, 48, 48);
  const material = new MeshBasicMaterial({ color: new Color(`hsl(${hue}, 70%, 60%)`) });
  const cube = new Mesh(geometry, material);
  cube.rotation.set(0.6, 0.8, 0.2);
  scene.add(cube);
}
