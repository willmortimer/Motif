/**
 * Axonometric node-scaffold generative system for Motif examples.
 *
 * Models a common “logo lab” feature set as pure data + draw:
 * seed, geometry knobs, optional motion, palette — reviewed as Motif
 * args/variants, not as a live scrubber UI.
 */

export interface ScaffoldNode {
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  depth: number;
}

export interface ScaffoldEdge {
  a: number;
  b: number;
  depth: number;
}

export interface GlowNode {
  i: number;
  phase: number;
  rate: number;
}

export interface PulseRoute {
  path: number[];
  t: number;
  speed: number;
}

export interface ScaffoldParams {
  divisions: number;
  tiltDeg: number;
  depthFade: number;
  nodeSize: number;
  glowNodes: number;
  pulseCount: number;
  /** Multiplier on pulse travel (paired with `time`). */
  pulseSpeed: number;
  signal: string;
  highlight: string;
  ground: string;
  /** Seconds — freezes glow breathe / pulse position. */
  time: number;
  /** When false, skip glow halos and traveling pulses (brand-export mode). */
  motion: boolean;
}

export interface ScaffoldSystem {
  nodes: ScaffoldNode[];
  edges: ScaffoldEdge[];
  glowing: GlowNode[];
  pulses: PulseRoute[];
  size: number;
}

export function clampDivisions(value: number): number {
  return Math.max(1, Math.min(6, Math.round(value)));
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = hex.replace("#", "").trim();
  const full =
    normalized.length === 3
      ? normalized
          .split("")
          .map((ch) => `${ch}${ch}`)
          .join("")
      : normalized;
  const int = Number.parseInt(full, 16);
  if (!Number.isFinite(int) || full.length !== 6) {
    return { r: 59, g: 130, b: 246 };
  }
  return { r: (int >> 16) & 255, g: (int >> 8) & 255, b: int & 255 };
}

export function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r},${g},${b},${a})`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function seededShuffle(items: number[], random: () => number): number[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Build a projected 3D grid graph plus seeded glow/pulse state.
 */
export function buildScaffold(
  size: number,
  params: ScaffoldParams,
  random: () => number,
): ScaffoldSystem {
  const n = clampDivisions(params.divisions);
  const T = (params.tiltDeg * Math.PI) / 180;
  const ax = Math.cos(T);
  const ay = Math.sin(T);
  const w = 2 * n * ax;
  const h = 2 * n * ay + n;
  const s = (size * 0.62) / Math.max(w, h);
  const cx = size / 2;
  const pyMin = -n;
  const pyMax = 2 * n * ay;
  const yOff = (pyMin + pyMax) / 2;

  const nodes: ScaffoldNode[] = [];
  const index = new Map<string, number>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

  for (let x = 0; x <= n; x += 1) {
    for (let y = 0; y <= n; y += 1) {
      for (let z = 0; z <= n; z += 1) {
        const px = cx + (x - z) * ax * s;
        const py = size / 2 + ((x + z) * ay - y - yOff) * s;
        index.set(key(x, y, z), nodes.length);
        nodes.push({
          x,
          y,
          z,
          px,
          py,
          depth: (x + y + z) / (3 * n),
        });
      }
    }
  }

  const edges: ScaffoldEdge[] = [];
  const dirs: Array<[number, number, number]> = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (const nd of nodes) {
    for (const [dx, dy, dz] of dirs) {
      const to = index.get(key(nd.x + dx, nd.y + dy, nd.z + dz));
      if (to === undefined) {
        continue;
      }
      const a = index.get(key(nd.x, nd.y, nd.z));
      if (a === undefined) {
        continue;
      }
      edges.push({
        a,
        b: to,
        depth: (nd.depth + nodes[to]!.depth) / 2,
      });
    }
  }

  const glowing: GlowNode[] = [];
  const pulses: PulseRoute[] = [];

  if (params.motion) {
    const nearCorner = nodes.findIndex(
      (nd) => nd.x === n && nd.y === n && nd.z === n,
    );
    const candidates = seededShuffle(
      [...nodes.keys()].filter((i) => i !== nearCorner),
      random,
    );
    const glowCount = Math.max(
      0,
      Math.min(Math.round(params.glowNodes), candidates.length),
    );
    for (let k = 0; k < glowCount; k += 1) {
      glowing.push({
        i: candidates[k]!,
        phase: random() * Math.PI * 2,
        rate: 0.5 + random() * 0.6,
      });
    }

    const pulseCount = Math.max(0, Math.round(params.pulseCount));
    for (let k = 0; k < pulseCount; k += 1) {
      let cur: [number, number, number] = [
        Math.floor(random() * (n + 1)),
        Math.floor(random() * (n + 1)),
        Math.floor(random() * (n + 1)),
      ];
      const path: number[] = [index.get(key(...cur))!];
      let prevAxis = -1;
      const steps = 4 + Math.floor(random() * 4);
      for (let step = 0; step < steps; step += 1) {
        const options: Array<{ axis: number; next: [number, number, number] }> =
          [];
        for (const [axis, dir] of [
          [0, 1],
          [1, 1],
          [2, 1],
          [0, -1],
          [1, -1],
          [2, -1],
        ] as const) {
          if (axis === prevAxis) {
            continue;
          }
          const next: [number, number, number] = [...cur];
          next[axis] += dir;
          if (next[axis]! >= 0 && next[axis]! <= n) {
            options.push({ axis, next });
          }
        }
        if (options.length === 0) {
          break;
        }
        const pick = options[Math.floor(random() * options.length)]!;
        cur = pick.next;
        prevAxis = pick.axis;
        path.push(index.get(key(...cur))!);
      }
      if (path.length > 1) {
        pulses.push({
          path,
          t: random() * (path.length - 1),
          speed: 0.6 + random() * 0.8,
        });
      }
    }
  }

  return { nodes, edges, glowing, pulses, size };
}

export function edgeAlpha(depth: number, depthFade: number): number {
  const lo = 1 - depthFade;
  return lerp(lo, 1, depth ** 1.6);
}

/** Static SVG for brand / board / export review. */
export function renderScaffoldSvg(
  system: ScaffoldSystem,
  params: ScaffoldParams,
): string {
  const { nodes, edges, glowing, pulses, size } = system;
  const n = clampDivisions(params.divisions);
  const scale = 2 / Math.max(n, 2);
  const parts: string[] = [];

  parts.push(
    `<rect width="${size}" height="${size}" fill="${params.ground}"/>`,
  );
  parts.push(
    `<ellipse cx="${size / 2}" cy="${size / 2}" rx="${size * 0.45}" ry="${size * 0.45}" fill="${rgba(params.signal, 0.04)}"/>`,
  );

  const sorted = [...edges].sort((e1, e2) => e1.depth - e2.depth);
  for (const e of sorted) {
    const a = nodes[e.a]!;
    const b = nodes[e.b]!;
    const weight = lerp(1.6, 4.2, e.depth) * scale;
    const alpha = edgeAlpha(e.depth, params.depthFade) * 0.82;
    parts.push(
      `<line x1="${a.px.toFixed(2)}" y1="${a.py.toFixed(2)}" x2="${b.px.toFixed(2)}" y2="${b.py.toFixed(2)}" stroke="${rgba(params.signal, alpha)}" stroke-width="${weight.toFixed(2)}" stroke-linecap="round"/>`,
    );
  }

  for (const nd of nodes) {
    const corner =
      [0, n].includes(nd.x) &&
      [0, n].includes(nd.y) &&
      [0, n].includes(nd.z);
    const diameter =
      (corner ? 16 : 9) *
      params.nodeSize *
      scale *
      lerp(0.7, 1.15, nd.depth);
    const alpha = edgeAlpha(nd.depth, params.depthFade) * 0.92;
    parts.push(
      `<circle cx="${nd.px.toFixed(2)}" cy="${nd.py.toFixed(2)}" r="${(diameter / 2).toFixed(2)}" fill="${rgba(params.highlight, alpha)}"/>`,
    );
  }

  if (params.motion) {
    for (const gl of glowing) {
      const nd = nodes[gl.i]!;
      const breathe =
        0.5 +
        0.5 *
          Math.sin(params.time * gl.rate * Math.PI * 2 * 0.25 + gl.phase);
      for (let ring = 3; ring >= 1; ring -= 1) {
        const d = (46 - ring * 10) * scale * (0.7 + 0.5 * breathe);
        parts.push(
          `<circle cx="${nd.px.toFixed(2)}" cy="${nd.py.toFixed(2)}" r="${(d / 2).toFixed(2)}" fill="${rgba(params.signal, breathe * 0.1 * ring)}"/>`,
        );
      }
      const core = 13 * params.nodeSize * scale;
      parts.push(
        `<circle cx="${nd.px.toFixed(2)}" cy="${nd.py.toFixed(2)}" r="${(core / 2).toFixed(2)}" fill="${rgba(params.highlight, (150 + 105 * breathe) / 255)}"/>`,
      );
    }
  }

  const anchor = nodes.find((nd) => nd.x === n && nd.y === n && nd.z === n);
  if (anchor) {
    const pulseA = params.motion
      ? 0.5 + 0.5 * Math.sin(params.time * 1.4)
      : 0.65;
    const halo = 64 * scale * (0.8 + 0.3 * pulseA);
    parts.push(
      `<circle cx="${anchor.px.toFixed(2)}" cy="${anchor.py.toFixed(2)}" r="${(halo / 2).toFixed(2)}" fill="${rgba(params.signal, (40 + 40 * pulseA) / 255)}"/>`,
    );
    const core = 26 * params.nodeSize * scale;
    parts.push(
      `<circle cx="${anchor.px.toFixed(2)}" cy="${anchor.py.toFixed(2)}" r="${(core / 2).toFixed(2)}" fill="${params.signal}"/>`,
    );
  }

  if (params.motion) {
    for (const pulse of pulses) {
      const span = pulse.path.length - 1;
      const traveled =
        (pulse.t + params.time * pulse.speed * params.pulseSpeed) % span;
      const seg = Math.floor(traveled);
      const frac = traveled - seg;
      const a = nodes[pulse.path[seg]!]!;
      const b = nodes[pulse.path[seg + 1]!]!;
      for (let k = 0; k < 6; k += 1) {
        const tf = Math.max(0, frac - k * 0.06);
        const px = lerp(a.px, b.px, tf);
        const py = lerp(a.py, b.py, tf);
        const d = (10 - k) * scale;
        parts.push(
          `<circle cx="${px.toFixed(2)}" cy="${py.toFixed(2)}" r="${(d / 2).toFixed(2)}" fill="${rgba(params.highlight, 0.47 * (1 - k / 6))}"/>`,
        );
      }
      const hx = lerp(a.px, b.px, frac);
      const hy = lerp(a.py, b.py, frac);
      parts.push(
        `<circle cx="${hx.toFixed(2)}" cy="${hy.toFixed(2)}" r="${(12 * scale) / 2}" fill="${rgba(params.highlight, 0.92)}"/>`,
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Scaffold mark">
${parts.join("\n")}
</svg>`;
}

/** Canvas still for exploratory raster review. */
export function drawScaffoldCanvas(
  ctx: CanvasRenderingContext2D,
  system: ScaffoldSystem,
  params: ScaffoldParams,
): void {
  const { nodes, edges, glowing, pulses, size } = system;
  const n = clampDivisions(params.divisions);
  const scale = 2 / Math.max(n, 2);

  ctx.fillStyle = params.ground;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = rgba(params.signal, 0.04);
  ctx.beginPath();
  ctx.ellipse(size / 2, size / 2, size * 0.45, size * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  const sorted = [...edges].sort((e1, e2) => e1.depth - e2.depth);
  for (const e of sorted) {
    const a = nodes[e.a]!;
    const b = nodes[e.b]!;
    ctx.strokeStyle = rgba(
      params.signal,
      edgeAlpha(e.depth, params.depthFade) * 0.82,
    );
    ctx.lineWidth = lerp(1.6, 4.2, e.depth) * scale;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(a.px, a.py);
    ctx.lineTo(b.px, b.py);
    ctx.stroke();
  }

  for (const nd of nodes) {
    const corner =
      [0, n].includes(nd.x) &&
      [0, n].includes(nd.y) &&
      [0, n].includes(nd.z);
    const diameter =
      (corner ? 16 : 9) *
      params.nodeSize *
      scale *
      lerp(0.7, 1.15, nd.depth);
    ctx.fillStyle = rgba(
      params.highlight,
      edgeAlpha(nd.depth, params.depthFade) * 0.92,
    );
    ctx.beginPath();
    ctx.arc(nd.px, nd.py, diameter / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  if (params.motion) {
    for (const gl of glowing) {
      const nd = nodes[gl.i]!;
      const breathe =
        0.5 +
        0.5 *
          Math.sin(params.time * gl.rate * Math.PI * 2 * 0.25 + gl.phase);
      for (let ring = 3; ring >= 1; ring -= 1) {
        ctx.fillStyle = rgba(params.signal, breathe * 0.1 * ring);
        const d = (46 - ring * 10) * scale * (0.7 + 0.5 * breathe);
        ctx.beginPath();
        ctx.arc(nd.px, nd.py, d / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = rgba(params.highlight, (150 + 105 * breathe) / 255);
      ctx.beginPath();
      ctx.arc(nd.px, nd.py, (13 * params.nodeSize * scale) / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const anchor = nodes.find((nd) => nd.x === n && nd.y === n && nd.z === n);
  if (anchor) {
    const pulseA = params.motion
      ? 0.5 + 0.5 * Math.sin(params.time * 1.4)
      : 0.65;
    ctx.fillStyle = rgba(params.signal, (40 + 40 * pulseA) / 255);
    ctx.beginPath();
    ctx.arc(
      anchor.px,
      anchor.py,
      (64 * scale * (0.8 + 0.3 * pulseA)) / 2,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.fillStyle = params.signal;
    ctx.beginPath();
    ctx.arc(
      anchor.px,
      anchor.py,
      (26 * params.nodeSize * scale) / 2,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  if (params.motion) {
    for (const pulse of pulses) {
      const span = pulse.path.length - 1;
      const traveled =
        (pulse.t + params.time * pulse.speed * params.pulseSpeed) % span;
      const seg = Math.floor(traveled);
      const frac = traveled - seg;
      const a = nodes[pulse.path[seg]!]!;
      const b = nodes[pulse.path[seg + 1]!]!;
      for (let k = 0; k < 6; k += 1) {
        const tf = Math.max(0, frac - k * 0.06);
        ctx.fillStyle = rgba(params.highlight, 0.47 * (1 - k / 6));
        ctx.beginPath();
        ctx.arc(
          lerp(a.px, b.px, tf),
          lerp(a.py, b.py, tf),
          ((10 - k) * scale) / 2,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.fillStyle = rgba(params.highlight, 0.92);
      ctx.beginPath();
      ctx.arc(
        lerp(a.px, b.px, frac),
        lerp(a.py, b.py, frac),
        (12 * scale) / 2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
}
