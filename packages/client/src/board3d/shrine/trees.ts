/**
 * The shrine's vegetation (PLAN-X X3, regrown in PLAN-Z), built in code: a garden pine leaning over the water from the
 * headland, a tree by the bridge and another beyond it whose kind follows the season (`season.ts`: the plum flowers in
 * the snow, then the cherry, the maple green, the maple red), clipped bushes and grass along the shores. The wood is
 * curved tubes merged into one mesh. The foliage is made of pads, as a gardener shapes them: cards cut from an atlas
 * drawn on a canvas, lying over each pad, shaded with the pad's own roundness (never card by card), swaying.
 */
import {
  type BufferAttribute,
  type BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { ArenaMaterial } from "../assets";
import { merged, tube } from "../common/kit";
import { tiledMaterial } from "../common/materials";
import { hash, sequence } from "../common/noise";
import type { Night } from "./night";
import type { Mound, ShrinePlan } from "./plan";
import type { Foliage, SeasonLook, Tile, TreeKind } from "./season";
import { surface } from "./surface";

/** The atlas: four columns, two rows of 256 px. */
const TILES: Record<Tile, [number, number]> = {
  blossom: [0, 0],
  maple: [1, 0],
  leaves: [2, 0],
  needles: [3, 0],
  grass: [1, 1],
  plum: [2, 1],
  heads: [3, 1],
};
const COLS = 4;
const ROWS = 2;
const CELL = 256;

/**
 * A momiji leaf with its center at (x, y): seven pointed lobes fanned from the stem, the middle one `s` long toward
 * `turn`, the basal pair small and pointing back; toothed edges, a stem, veins in `vein`. Filled with the current style.
 */
export function mapleLeaf(g: CanvasRenderingContext2D, x: number, y: number, s: number, turn: number, vein: string): void {
  const lobes: [number, number][] = [
    [-1.95, 0.45],
    [-1.25, 0.76],
    [-0.62, 0.94],
    [0, 1],
    [0.62, 0.94],
    [1.25, 0.76],
    [1.95, 0.45],
  ];
  const sinus = [0.2, 0.28, 0.3, 0.3, 0.28, 0.2];
  // A point `d` along the lobe at angle `a` from the middle one, `l` across it (toward greater angles).
  const on = (a: number, d: number, l: number): [number, number] => {
    const t = turn + a;
    return [x + (Math.cos(t) * d - Math.sin(t) * l) * s, y + (Math.sin(t) * d + Math.cos(t) * l) * s];
  };
  // One edge of a lobe, from its sinus to its tip, toothed.
  const edge = (a: number, len: number, from: [number, number], side: number): [number, number][] => {
    const c1 = on(a, 0.4 * len, side * 0.17 * len);
    const c2 = on(a, 0.75 * len, side * 0.07 * len);
    const tip = on(a, len, 0);
    const out: [number, number][] = [];
    const n = 16;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
      let px = w[0] * from[0] + w[1] * c1[0] + w[2] * c2[0] + w[3] * tip[0];
      let py = w[0] * from[1] + w[1] * c1[1] + w[2] * c2[1] + w[3] * tip[1];
      // Teeth leaning toward the tip, none at the sinus or the tip.
      if (k % 2 && t > 0.2 && t < 0.85) {
        const across = side * 0.03 * len * s;
        const along = 0.025 * len * s;
        px += Math.cos(turn + a) * along - Math.sin(turn + a) * across;
        py += Math.sin(turn + a) * along + Math.cos(turn + a) * across;
      }
      out.push([px, py]);
    }
    return out;
  };
  const stem = turn + Math.PI;
  const outline: [number, number][] = [[x + Math.cos(stem - 0.3) * 0.08 * s, y + Math.sin(stem - 0.3) * 0.08 * s]];
  lobes.forEach(([a, len], i) => {
    const before = outline[outline.length - 1] as [number, number];
    const next = lobes[i + 1];
    const after: [number, number] = next
      ? on((a + next[0]) / 2, sinus[i] as number, 0)
      : [x + Math.cos(stem + 0.3) * 0.08 * s, y + Math.sin(stem + 0.3) * 0.08 * s];
    outline.push(...edge(a, len, before, -1).slice(1), ...edge(a, len, after, 1).reverse().slice(1));
  });
  g.beginPath();
  for (const [px, py] of outline) g.lineTo(px, py);
  g.fill();
  g.lineCap = "round";
  g.strokeStyle = g.fillStyle;
  g.lineWidth = Math.max(1, s * 0.05);
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(...on(Math.PI, 0.3, 0.06), ...on(Math.PI, 0.6, 0.12));
  g.stroke();
  g.strokeStyle = vein;
  g.lineWidth = Math.max(1, s * 0.025);
  for (const [a, len] of lobes) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(...on(a, len * 0.85, 0));
    g.stroke();
  }
}

/** A flower of five petals, `s` in radius, its heart darker. */
function flower(g: CanvasRenderingContext2D, x: number, y: number, s: number, turn: number, light: number, round: boolean): void {
  for (let p = 0; p < 5; p++) {
    const a = turn + (p / 5) * Math.PI * 2;
    const v = Math.round(light - 12 * hash(p, Math.round(x), Math.round(y)));
    g.fillStyle = `rgb(${v}, ${v}, ${v})`;
    g.beginPath();
    g.ellipse(x + Math.cos(a) * s * 0.52, y + Math.sin(a) * s * 0.52, s * 0.5, s * (round ? 0.46 : 0.36), a, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = round ? "rgb(150, 118, 70)" : "rgb(176, 138, 146)";
  g.beginPath();
  g.arc(x, y, s * 0.2, 0, Math.PI * 2);
  g.fill();
}

/** The foliage, light gray on transparent: each card's own color gives its hue. */
function atlas(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = CELL * COLS;
  c.height = CELL * ROWS;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const r = sequence(7);
  const gray = (from: number, to: number) => {
    const v = Math.round(from + r() * (to - from));
    return `rgb(${v}, ${v}, ${v})`;
  };
  /** Somewhere in the tile, thinner towards its corners, `edge` px off its sides. */
  const spot = (edge: number): [number, number] => {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * (CELL / 2 - edge);
    return [CELL / 2 + Math.cos(a) * d, CELL / 2 + Math.sin(a) * d];
  };
  const at = (tile: Tile, draw: () => void) => {
    const [i, j] = TILES[tile];
    g.save();
    g.translate(i * CELL, j * CELL);
    g.beginPath();
    g.rect(2, 2, CELL - 4, CELL - 4);
    g.clip();
    draw();
    g.restore();
  };
  // Cherry: clusters of flowers packed together.
  at("blossom", () => {
    for (let k = 0; k < 34; k++) {
      const [x, y] = spot(24);
      flower(g, x, y, 16 + r() * 9, r() * 6.28, 210 + k * 1.3, false);
    }
  });
  // Plum: round flowers along a dark twig.
  at("plum", () => {
    g.strokeStyle = "rgb(34, 26, 24)";
    g.lineCap = "round";
    for (const [x0, y0, x1, y1, w] of [
      [20, 236, 226, 30, 7],
      [110, 150, 60, 40, 4],
      [150, 108, 232, 150, 4],
    ] as const) {
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo((x0 + x1) / 2 + 14, (y0 + y1) / 2 - 16, x1, y1);
      g.stroke();
      for (let k = 0; k < 7; k++) {
        const u = (k + r()) / 7;
        flower(
          g,
          x0 + (x1 - x0) * u + (r() - 0.5) * 34,
          y0 + (y1 - y0) * u + (r() - 0.5) * 34,
          13 + r() * 8,
          r() * 6.28,
          235,
          true,
        );
      }
    }
  });
  at("maple", () => {
    for (let k = 0; k < 15; k++) {
      const [x, y] = spot(34);
      g.fillStyle = gray(180 + k * 4, 200 + k * 3.6);
      mapleLeaf(g, x, y, 32 + r() * 14, r() * Math.PI * 2, "rgba(90, 80, 70, 0.55)");
    }
  });
  at("leaves", () => {
    for (let k = 0; k < 46; k++) {
      const [x, y] = spot(18);
      const a = r() * Math.PI * 2;
      const s = 19 + r() * 9;
      g.fillStyle = gray(150 + k * 1.6, 180 + k * 1.6);
      g.beginPath();
      g.ellipse(x, y, s, s * 0.42, a, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(70, 70, 60, 0.45)";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x - Math.cos(a) * s * 0.9, y - Math.sin(a) * s * 0.9);
      g.lineTo(x + Math.cos(a) * s * 0.9, y + Math.sin(a) * s * 0.9);
      g.stroke();
    }
  });
  // Pine: brushes of needles fanned from their shoots, dark at the heart, pale at the tips.
  at("needles", () => {
    g.lineCap = "round";
    for (let k = 0; k < 7; k++) {
      const a0 = (k / 7) * Math.PI * 2;
      const d = k ? 62 : 0;
      const x = 128 + Math.cos(a0) * d;
      const y = 128 + Math.sin(a0) * d;
      for (let p = 0; p < 46; p++) {
        const a = r() * Math.PI * 2;
        const l = 34 + r() * 26;
        const ex = x + Math.cos(a) * l;
        const ey = y + Math.sin(a) * l;
        const v = 140 + r() * 100;
        const fade = g.createLinearGradient(x, y, ex, ey);
        fade.addColorStop(0, `rgb(${v * 0.3}, ${v * 0.3}, ${v * 0.3})`);
        fade.addColorStop(1, `rgb(${v}, ${v}, ${v})`);
        g.strokeStyle = fade;
        g.lineWidth = 3.4;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(ex, ey);
        g.stroke();
      }
    }
  });
  at("grass", () => {
    for (let k = 0; k < 44; k++) {
      const x = 60 + r() * 136;
      const h = 110 + r() * 134;
      const bend = (x - 128) * 0.7 + (r() - 0.5) * 60;
      const v = 120 + r() * 110;
      const fade = g.createLinearGradient(0, CELL, 0, CELL - h);
      fade.addColorStop(0, `rgb(${v * 0.35}, ${v * 0.35}, ${v * 0.35})`);
      fade.addColorStop(1, `rgb(${v}, ${v}, ${v})`);
      g.fillStyle = fade;
      g.beginPath();
      g.moveTo(x - 4, CELL);
      g.quadraticCurveTo(x + bend * 0.2 - 3, CELL - h * 0.6, x + bend, CELL - h);
      g.quadraticCurveTo(x + bend * 0.2 + 4, CELL - h * 0.6, x + 4, CELL);
      g.fill();
    }
  });
  // Hydrangea: round heads of small four-petaled flowers over dark leaves.
  at("heads", () => {
    for (let k = 0; k < 16; k++) {
      const [x, y] = spot(30);
      g.fillStyle = `rgb(${48 + r() * 24}, ${70 + r() * 30}, ${40 + r() * 16})`;
      g.beginPath();
      g.ellipse(x, y, 30, 17, r() * 6.28, 0, Math.PI * 2);
      g.fill();
    }
    for (const [hx, hy, s] of [
      [84, 92, 50],
      [172, 118, 54],
      [112, 178, 48],
    ] as const)
      for (let k = 0; k < 60; k++) {
        const a = r() * 6.28;
        const d = Math.sqrt(r()) * s;
        const v = Math.round(250 - (d / s) * 70 - r() * 20);
        g.fillStyle = `rgb(${v}, ${v}, ${v})`;
        for (let p = 0; p < 4; p++) {
          const b = (p / 4) * 6.28 + a;
          g.beginPath();
          g.arc(hx + Math.cos(a) * d + Math.cos(b) * 5, hy + Math.sin(a) * d + Math.sin(b) * 5, 4.8, 0, 6.29);
          g.fill();
        }
      }
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A card showing one tile of the atlas, one unit wide; `base`: standing on its bottom edge. */
function card(tile: Tile, base = false): BufferGeometry {
  const g = new PlaneGeometry(1, 1);
  if (base) g.translate(0, 0.5, 0);
  const [i, j] = TILES[tile];
  const uv = g.getAttribute("uv") as BufferAttribute;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (i + uv.getX(k)) / COLS, 1 - (j + 1 - uv.getY(k)) / ROWS);
  return g;
}

/** A pad of foliage: a cloud `r` wide around `at`, `flat` times as high. */
export interface Pad {
  at: Vector3;
  r: number;
  flat: number;
}

export interface Tree {
  wood: BufferGeometry[];
  pads: Pad[];
}

const UP = new Vector3(0, 1, 0);

/**
 * A limb: a tube wandering from `from` along `way`, `length` long, thinning from `r0` to `r1`, drawn towards `pull`
 * (the light, the ground) as it goes. Its points.
 */
function limb(o: {
  wood: BufferGeometry[];
  rand: () => number;
  from: Vector3;
  way: Vector3;
  length: number;
  r0: number;
  r1: number;
  wander: number;
  pull?: Vector3;
  sides?: number;
}): Vector3[] {
  const steps = Math.max(3, Math.round(o.length / 0.16));
  const points = [o.from.clone()];
  const way = o.way.clone().normalize();
  const p = o.from.clone();
  for (let i = 0; i < steps; i++) {
    way.x += (o.rand() - 0.5) * o.wander;
    way.y += (o.rand() - 0.5) * o.wander * 0.7;
    way.z += (o.rand() - 0.5) * o.wander;
    if (o.pull) way.addScaledVector(o.pull, 1 / steps);
    way.normalize();
    p.addScaledVector(way, o.length / steps);
    points.push(p.clone());
  }
  // Rounded off at its end (seen from above, an open one shows its inside).
  const tip = p.clone().addScaledVector(way, o.r1);
  const share = steps / (steps + 1);
  o.wood.push(tube([...points, tip], (u) => (u > share + 1e-6 ? 1e-4 : o.r0 + (o.r1 - o.r0) * (u / share) ** 0.8), o.sides ?? 6));
  return points;
}

const at = (points: Vector3[], u: number): Vector3 => {
  const k = u * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(k));
  return (points[i] as Vector3).clone().lerp(points[i + 1] as Vector3, k - i);
};

/**
 * A tree grown from the origin, about `size` high, its trunk leaning by `lean` (x, z): a garden pine, its limbs level,
 * their pads flat; a broad crown forking (cherry, maple); a plum's crooked limbs and straight shoots. `bare`: with all
 * the twigs that its leaves would hide.
 */
export function growTree(kind: TreeKind, seed: number, size = 1, lean: [number, number] = [0, 0], bare = false): Tree {
  const rand = sequence(seed);
  const wood: BufferGeometry[] = [];
  const pads: Pad[] = [];
  const spin = rand() * Math.PI * 2;
  const heading = (a: number, y: number) => new Vector3(Math.cos(a), y, Math.sin(a)).normalize();
  if (kind === "pine") {
    const trunk = limb({
      wood,
      rand,
      from: new Vector3(),
      way: new Vector3(lean[0] * 1.5, 1, lean[1] * 1.5),
      length: size * (1 + 0.45 * Math.hypot(...lean)),
      r0: 0.095 * size,
      r1: 0.03 * size,
      wander: 0.42,
      pull: new Vector3(lean[0] * 0.2, 0.35, lean[1] * 0.2),
      sides: 9,
    });
    const limbs = 8;
    for (let i = 0; i < limbs; i++) {
      const u = 0.34 + (0.62 * i) / (limbs - 1);
      const from = at(trunk, u);
      const long = size * (0.74 - 0.42 * ((i / (limbs - 1)) as number)) * (0.85 + 0.3 * rand());
      const branch = limb({
        wood,
        rand,
        from,
        way: heading(spin + i * 2.4 + rand() * 0.5, 0.16),
        length: long,
        r0: 0.036 * size * (1.1 - 0.5 * u),
        r1: 0.012 * size,
        wander: 0.34,
        pull: new Vector3(0, -0.12, 0),
      });
      pads.push({ at: at(branch, 1).add(new Vector3(0, 0.03 * size, 0)), r: long * 0.46, flat: 0.34 });
      if (long > 0.42 * size) {
        const twig = limb({
          wood,
          rand,
          from: at(branch, 0.55),
          way: heading(spin + i * 2.4 + (rand() < 0.5 ? -1 : 1) * 0.95, 0.2),
          length: long * 0.5,
          r0: 0.016 * size,
          r1: 0.008 * size,
          wander: 0.3,
        });
        pads.push({ at: at(twig, 1).add(new Vector3(0, 0.03 * size, 0)), r: long * 0.36, flat: 0.36 });
      }
    }
    pads.push({ at: at(trunk, 1).add(new Vector3(0, 0.02 * size, 0)), r: 0.27 * size, flat: 0.5 });
    return { wood, pads };
  }
  // The others: a short trunk, limbs forking twice.
  const shape = {
    cherry: { trunk: 0.42, limbs: 5, open: 0.62, wander: 0.26, pad: 0.24, flat: 0.62, forks: 3, shoots: 0 },
    maple: { trunk: 0.36, limbs: 5, open: 0.55, wander: 0.24, pad: 0.25, flat: 0.42, forks: 3, shoots: 0 },
    plum: { trunk: 0.34, limbs: 4, open: 0.72, wander: 0.5, pad: 0.17, flat: 0.75, forks: 3, shoots: 0.5 },
  }[kind];
  const trunk = limb({
    wood,
    rand,
    from: new Vector3(),
    way: new Vector3(lean[0], 1, lean[1]),
    length: shape.trunk * size,
    r0: 0.085 * size,
    r1: 0.062 * size,
    wander: shape.wander,
    sides: 9,
  });
  for (let i = 0; i < shape.limbs; i++) {
    const a = spin + (i / shape.limbs) * Math.PI * 2 + (rand() - 0.5) * 0.6;
    const way = heading(a, 1.05 - shape.open + 0.4 * rand());
    way.x += lean[0] * 0.7;
    way.z += lean[1] * 0.7;
    const long = size * (0.46 + 0.16 * rand());
    const branch = limb({
      wood,
      rand,
      from: at(trunk, 0.72 + 0.28 * rand()),
      way,
      length: long,
      r0: 0.048 * size,
      r1: 0.022 * size,
      wander: shape.wander,
      pull: new Vector3(0, 0.12, 0),
      sides: 7,
    });
    for (let k = 0; k < shape.forks; k++) {
      const from = at(branch, k === 0 ? 1 : 0.45 + 0.45 * rand());
      const b = a + (k - 1) * 0.75 + (rand() - 0.5) * 0.5;
      const fork = limb({
        wood,
        rand,
        from,
        way: heading(b, 0.55 + 0.35 * rand()),
        length: long * (0.62 + 0.3 * rand()),
        r0: 0.022 * size,
        r1: 0.008 * size,
        wander: shape.wander,
        pull: new Vector3(0, kind === "plum" ? 0.5 : -0.25, 0),
        sides: 5,
      });
      pads.push({ at: at(fork, 1), r: size * shape.pad * (0.85 + 0.35 * rand()), flat: shape.flat });
      pads.push({ at: at(fork, 0.55), r: size * shape.pad * 0.8, flat: shape.flat });
      if (bare)
        for (let n = 0; n < 7; n++) {
          const twig = limb({
            wood,
            rand,
            from: at(fork, 0.25 + 0.75 * (n / 6)),
            way: heading(b + (n % 2 ? 1 : -1) * (0.4 + 0.6 * rand()), 0.3 + 0.7 * rand()),
            length: size * (0.13 + 0.12 * rand()),
            r0: 0.0075 * size,
            r1: 0.0025 * size,
            wander: 0.5,
            sides: 4,
          });
          for (const side of [-1, 1])
            limb({
              wood,
              rand,
              from: at(twig, 0.45 + 0.2 * rand()),
              way: heading(b + side * (0.5 + 0.7 * rand()) + (n % 2 ? 0.7 : -0.7), 0.4 + 0.6 * rand()),
              length: size * 0.09,
              r0: 0.004 * size,
              r1: 0.002 * size,
              wander: 0.4,
              sides: 3,
            });
        }
      if (shape.shoots)
        limb({
          wood,
          rand,
          from: at(fork, 0.5),
          way: new Vector3((rand() - 0.5) * 0.5, 1, (rand() - 0.5) * 0.5),
          length: size * 0.24,
          r0: 0.008 * size,
          r1: 0.003 * size,
          wander: 0.1,
          sides: 4,
        });
    }
  }
  pads.push({
    at: at(trunk, 1).add(new Vector3(lean[0] * 0.3, 0.46 * size, lean[1] * 0.3)),
    r: size * shape.pad * 1.25,
    flat: shape.flat,
  });
  return { wood, pads };
}

/** The cards of the foliage, gathered per tile: one instanced mesh each at the end. */
class Leaves {
  private tiles = new Map<Tile, { m: Matrix4; normal: Vector3; color: Color; wind: number; snow: number }[]>();

  add(tile: Tile, m: Matrix4, normal: Vector3, color: Color, wind: number, snow = 1): void {
    const list = this.tiles.get(tile) ?? [];
    list.push({ m, normal, color, wind, snow });
    this.tiles.set(tile, list);
  }

  /** Covers a pad: the cards on its cloud, mostly its top and its sides, turned outwards. */
  pad(p: Pad, f: Foliage, rand: () => number, size: number): void {
    const n = Math.round(f.dense * (p.r / size) ** 2 * (0.6 + p.flat));
    const out = new Vector3();
    const face = new Vector3();
    const q = new Quaternion();
    const roll = new Quaternion();
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const y = 1 - 1.35 * rand() ** 1.25;
      const w = Math.sqrt(Math.max(0, 1 - y * y));
      out.set(Math.cos(a) * w, y, Math.sin(a) * w);
      const deep = 0.7 + 0.34 * rand();
      const place = p.at.clone().add(new Vector3(out.x * p.r * deep, out.y * p.r * p.flat * deep, out.z * p.r * deep));
      // The cloud's own slope there: what the light sees.
      const normal = new Vector3(out.x, out.y / Math.max(0.35, p.flat), out.z).normalize().lerp(UP, 0.15).normalize();
      face
        .copy(normal)
        .add(new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(1.1))
        .normalize();
      q.setFromUnitVectors(new Vector3(0, 0, 1), face).multiply(
        roll.setFromAxisAngle(new Vector3(0, 0, 1), rand() * Math.PI * 2),
      );
      const s = size * (0.75 + 0.55 * rand());
      const color = new Color(f.colors[Math.floor(rand() * f.colors.length)]);
      // Darker in the cloud's heart and under it.
      color.multiplyScalar((0.42 + 0.58 * (0.5 + 0.5 * out.y)) * (0.55 + 0.45 * ((deep - 0.7) / 0.34)) * (0.85 + 0.3 * rand()));
      this.add(
        f.tile,
        new Matrix4().compose(place, q, new Vector3(s, s, s)),
        normal,
        color,
        0.022,
        (f.snow ?? 1) * (0.3 + 0.7 * ((deep - 0.7) / 0.34)) * (0.8 + 0.4 * rand()),
      );
    }
  }

  meshes(material: MeshStandardMaterial, standing: Set<Tile>): InstancedMesh[] {
    return [...this.tiles].map(([tile, list]) => {
      const geometry = card(tile, standing.has(tile));
      const normals = new Float32Array(list.length * 3);
      const winds = new Float32Array(list.length);
      const snows = new Float32Array(list.length);
      const mesh = new InstancedMesh(geometry, material, list.length);
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
      list.forEach((l, i) => {
        mesh.setMatrixAt(i, l.m);
        mesh.setColorAt(i, l.color);
        normals.set([l.normal.x, l.normal.y, l.normal.z], i * 3);
        winds[i] = l.wind;
        snows[i] = l.snow;
      });
      geometry.setAttribute("aCrown", new InstancedBufferAttribute(normals, 3));
      geometry.setAttribute("aWind", new InstancedBufferAttribute(winds, 1));
      geometry.setAttribute("aHold", new InstancedBufferAttribute(snows, 1));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    });
  }
}

/** The foliage's material: the atlas cut out, lit by the pads' normals from both sides. */
function foliage(texture: CanvasTexture, night: Night, snow: number): MeshStandardMaterial {
  const m = new MeshStandardMaterial({
    map: texture,
    // (No alpha-to-coverage: dithered by some drivers, small leaves turn into a grid of dots.)
    alphaTest: 0.38,
    side: DoubleSide,
    roughness: 0.72,
    metalness: 0,
    envMapIntensity: 0.5,
  });
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.vertexShader = `attribute vec3 aCrown;\nattribute float aHold;\nvarying float vHold;\n${shader.vertexShader.replace(
      "#include <defaultnormal_vertex>",
      "#include <defaultnormal_vertex>\ntransformedNormal = normalMatrix * aCrown;\nvHold = aHold;",
    )}`;
    shader.fragmentShader = `varying float vHold;\n${shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;",
    )}`;
  };
  m.customProgramCacheKey = () => "shrine-foliage";
  // The snow lies on the tips, thicker on the tops; the dark between them stays.
  const held =
    "vHold * max(smoothstep(0.08, 0.5, texture2D(map, vMapUv).g), smoothstep(0.3, 0.62, sGrain) * 0.6 * smoothstep(0.7, 0.95, sN.y))";
  return surface(m, night, { snow: snow * 0.95, held, through: 1.1, wind: true });
}

export interface Vegetation {
  group: Group;
  dispose(): void;
}

export function createVegetation(o: {
  plan: ShrinePlan;
  materials: Record<string, ArenaMaterial>;
  night: Night;
  look: SeasonLook;
  /** The share of the most foliage at this quality. */
  amount: number;
}): Vegetation {
  const { plan, night, look } = o;
  const group = new Group();
  const texture = atlas();
  const leafMat = foliage(texture, night, look.snow);
  const bark = tiledMaterial(o.materials.bark, 0.55, "#8a7466");
  surface(bark, night, { snow: look.snow });
  const leaves = new Leaves();
  const wood: BufferGeometry[] = [];

  const plant = (kind: TreeKind, f: Foliage | null, x: number, z: number, size: number, seed: number, lean: [number, number]) => {
    const y = plan.height(x, z) - 0.05;
    const tree = growTree(kind, seed, size, lean, !f);
    for (const g of tree.wood) wood.push(g.translate(x, y, z));
    if (!f) return;
    const rand = sequence(seed * 31);
    const dense = { ...f, dense: f.dense * o.amount };
    for (const p of tree.pads) {
      p.at.add(new Vector3(x, y, z));
      leaves.pad(p, dense, rand, f.size);
    }
  };
  const { stage } = plan;
  const { headland, island, spit, islets } = plan.mounds;
  /** Lit as gardens are at night: a lamp hidden under a crown, `up` over the ground, its leaves glowing with it. */
  const uplight = (x: number, z: number, up: number, power: number, reach: number) => {
    night.lamps.add({ at: { x, y: Math.max(plan.level, plan.height(x, z)) + up, z }, color: "#ffc890", power, reach, glow: 0 });
  };
  uplight(spit.x - 0.35, spit.z + 0.3, 0.8, 1.25, 2);
  uplight(headland.x + 1.75, headland.z - 1.9, 0.62, 1.3, 1.9);
  // Under the pine's boughs over the water, on the stage's side.
  uplight(stage.x0 - 1.05, stage.z0 + 6.35, 1.08, 3, 1.9);
  // The pine leans out over the water from the headland; a tree by the bridge, one beyond the pine; a dwarf on an islet.
  plant("pine", look.pine, stage.x0 - 2.3, stage.z0 + 6.3, 1.75, 11, [0.4, -0.12]);
  plant(look.near.kind, look.near.foliage, spit.x - 0.12, spit.z, 1.36, 23, [-0.22, 0.12]);
  plant(look.far.kind, look.far.foliage, headland.x + 1.5, headland.z - 1.9, 1.35, 37, [0.3, -0.25]);
  const dwarf = islets[0] as Mound;
  plant("pine", look.pine, dwarf.x - 0.32, dwarf.z - 0.05, 0.72, 41, [-0.35, 0.1]);

  // Clipped bushes along the shores, round, close to the ground.
  const rand = sequence(97);
  const bush = (x: number, z: number, r: number) => {
    const y = plan.height(x, z);
    if (y < plan.level + 0.08) return;
    leaves.pad(
      { at: new Vector3(x, y + r * 0.18, z), r, flat: 0.72 },
      { ...look.bush, dense: look.bush.dense * o.amount },
      rand,
      look.bush.size,
    );
  };
  for (const [m, spots] of [
    [
      headland,
      [
        [0.75, 0.55, 0.3],
        [0.86, 0.2, 0.24],
        [0.62, 0.78, 0.36],
        [0.5, -0.62, 0.3],
        [0.7, -0.4, 0.22],
      ],
    ],
    [
      island,
      [
        [-0.78, 0.55, 0.28],
        [-0.55, 0.74, 0.34],
        [-0.2, 0.86, 0.3],
        [-0.74, -0.42, 0.26],
        [-0.5, -0.8, 0.3],
      ],
    ],
    [
      spit,
      [
        [-0.62, 0.5, 0.24],
        [0.2, 0.75, 0.28],
        [0.7, 0.1, 0.24],
      ],
    ],
  ] as [Mound, [number, number, number][]][])
    for (const [u, v, r] of spots) bush(m.x + u * m.rx, m.z + v * m.rz, r);

  // Grass and reeds: tufts at the shores' edges.
  const q = new Quaternion();
  const tufts = Math.round(230 * o.amount * (look.snow ? 0.45 : 1));
  const lands = [headland, headland, island, spit, ...islets];
  for (let i = 0, tries = 0; i < tufts && tries < tufts * 8; tries++) {
    const m = lands[tries % lands.length] as Mound;
    const a = rand() * Math.PI * 2;
    const d = 0.55 + 0.6 * rand();
    const x = m.x + Math.cos(a) * m.rx * d;
    const z = m.z + Math.sin(a) * m.rz * d;
    const y = plan.height(x, z);
    if (y < plan.level - 0.06) continue;
    i++;
    const s = 0.13 + 0.15 * rand();
    const turn = rand() * Math.PI;
    for (const more of [0, Math.PI / 2]) {
      q.setFromAxisAngle(UP, turn + more);
      const color = new Color(look.grass[Math.floor(rand() * look.grass.length)]).multiplyScalar(0.7 + 0.5 * rand());
      leaves.add("grass", new Matrix4().compose(new Vector3(x, y - 0.015, z), q, new Vector3(s * 1.15, s, s)), UP, color, 0.03);
    }
  }

  const woods = new Mesh(merged(wood), bark);
  woods.castShadow = true;
  woods.receiveShadow = true;
  const crowns = leaves.meshes(leafMat, new Set<Tile>(["grass"]));
  group.add(woods, ...crowns);
  return {
    group,
    dispose() {
      woods.geometry.dispose();
      for (const c of crowns) {
        c.geometry.dispose();
        c.dispose();
      }
      for (const t of [bark.map, bark.normalMap, bark.aoMap]) t?.dispose();
      for (const x of [texture, leafMat, bark]) x.dispose();
    },
  };
}
