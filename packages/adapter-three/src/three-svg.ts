import { createRequire } from "node:module";

import {
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  type Camera,
} from "three";
import { SVGRenderer } from "three/examples/jsm/renderers/SVGRenderer.js";

export type ThreeSvgSceneFn = (scene: {
  scene: Scene;
  camera: Camera;
  width: number;
  height: number;
}) => void;

const require = createRequire(import.meta.url);

function installDom(): () => void {
  const { JSDOM } = require("jsdom") as typeof import("jsdom");
  const dom = new JSDOM("<!DOCTYPE html><html><body></body></html>");
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
  };

  globalThis.window = dom.window as unknown as Window & typeof globalThis;
  globalThis.document = dom.window.document;

  return () => {
    globalThis.window = previous.window;
    globalThis.document = previous.document;
  };
}

/**
 * Render a Three.js scene through SVGRenderer for deterministic vector output.
 */
export function runThreeSvgScene(
  build: ThreeSvgSceneFn,
  width: number,
  height: number,
): string {
  const restoreDom = installDom();

  try {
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

    const renderer = new SVGRenderer();
    renderer.setSize(width, height);
    renderer.render(scene, camera);

    const svg = renderer.domElement.outerHTML.trim();
    if (!svg.startsWith("<svg")) {
      throw new Error("Three.js SVGRenderer did not produce an <svg> document");
    }

    return svg;
  } finally {
    restoreDom();
  }
}

export function defaultCubeScene({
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
