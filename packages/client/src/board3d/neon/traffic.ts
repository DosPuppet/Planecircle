/**
 * What moves through the city (PLAN-AA): flying cars that come down the avenue, bank and dive into the canyons; the maglev
 * that runs along our roof, its windows' light sweeping the battlefields (`surface.ts`); two patrol drones that light the
 * deck; the searchlights; an airship no one sees but in the wet deck. The cars follow their ways in the vertex shader
 * (`paths.ts`); the rest is a few meshes moved whole.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type Object3D,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Vector4,
} from "three";
import { Joinery, merged, type Paint, placed, tube } from "../common/kit";
import { hash } from "../common/noise";
import { type Air, BEAMS, NEON } from "./air";
import { GLYPHS } from "./glyphs";
import { PATHS_GLSL, Paths, type Way } from "./paths";
import type { NeonPlan } from "./plan";
import type { Screens } from "./screens";
import { WINDOW } from "./surface";
import { cityworks, lit, PAINTS } from "./works";

/** Seconds between two trains; how fast they go (units a second); their cars, and the windows of each. */
export const TRAIN_EVERY = 25;
const TRAIN_SPEED = 10.5;
const CARS = 4;
const WINDOWS = 7;
const CAR = WINDOWS * WINDOW.pitch;
export const TRAIN_LENGTH = CARS * CAR;

/** Where the train is at a time: its head, or null between two. */
export function trainAt(plan: Pick<NeonPlan, "rail">, time: number): number | null {
  const run = ((time % TRAIN_EVERY) + TRAIN_EVERY) % TRAIN_EVERY;
  const head = plan.rail.from + 2 - run * TRAIN_SPEED;
  return head + TRAIN_LENGTH < plan.rail.to ? null : head;
}

/** A shape through sections: each its place along z, its half width at the bottom and the top, its bottom, its top. */
function loft(sections: [z: number, low: number, high: number, bottom: number, top: number][]): BufferGeometry {
  const rings = sections.map(([z, a, b, y0, y1]) => {
    const m = (y0 + y1) / 2;
    const w = Math.max(a, b) * 1.06;
    return [
      [-a, y0, z],
      [a, y0, z],
      [w, m, z],
      [b, y1, z],
      [-b, y1, z],
      [-w, m, z],
    ] as [number, number, number][];
  });
  const p: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => p.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < rings.length - 1; i++) {
    const [r, s] = [rings[i] as number[][], rings[i + 1] as number[][]];
    for (let k = 0; k < 6; k++) quad(r[k] as number[], r[(k + 1) % 6] as number[], s[(k + 1) % 6] as number[], s[k] as number[]);
  }
  const cap = (r: number[][], flip: boolean) => {
    for (let k = 1; k < 5; k++)
      p.push(...(r[0] as number[]), ...(r[flip ? k : k + 1] as number[]), ...(r[flip ? k + 1 : k] as number[]));
  };
  cap(rings[0] as number[][], false);
  cap(rings[rings.length - 1] as number[][], true);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

/** White in a car's paint stands for its own color. */
const BODY: Paint = { color: new Color(1, 1, 1), rough: 0.25, metal: 0.55, glow: 0, cover: 1 };

/** A flying car, its nose towards -z. */
function carGeometry(): BufferGeometry {
  const j = new Joinery();
  j.add(
    BODY,
    loft([
      [-0.46, 0.09, 0.05, 0, 0.035],
      [-0.34, 0.16, 0.13, -0.03, 0.07],
      [-0.08, 0.19, 0.16, -0.045, 0.1],
      [0.26, 0.19, 0.16, -0.045, 0.11],
      [0.43, 0.15, 0.12, -0.01, 0.1],
    ]),
  );
  j.add(
    PAINTS.black,
    loft([
      [-0.2, 0.12, 0.09, 0.07, 0.085],
      [-0.04, 0.13, 0.095, 0.08, 0.19],
      [0.16, 0.13, 0.095, 0.09, 0.19],
      [0.33, 0.11, 0.08, 0.09, 0.115],
    ]),
  );
  for (const s of [-1, 1]) {
    for (const z of [-0.24, 0.26]) {
      j.add(PAINTS.dark, new CylinderGeometry(0.06, 0.07, 0.07, 10), [s * 0.22, -0.03, z]);
      j.add(lit("#7fe9ff", 3.2), new CylinderGeometry(0.05, 0.05, 0.01, 10), [s * 0.22, -0.068, z]);
      j.add(lit("#7fe9ff", 1.6), new TorusGeometry(0.066, 0.009, 4, 12), [s * 0.22, 0.004, z], [Math.PI / 2, 0, 0]);
    }
    j.box(lit("#fff4dc", 9), [0.07, 0.018, 0.02], [s * 0.095, 0.03, -0.42], [0, s * -0.5, 0]);
    j.box(BODY, [0.02, 0.07, 0.12], [s * 0.13, 0.15, 0.38], [0.5, 0, 0]);
  }
  j.box(BODY, [0.3, 0.014, 0.08], [0, 0.18, 0.42]);
  j.box(lit("#ff1a14", 5), [0.26, 0.02, 0.015], [0, 0.06, 0.435]);
  return j.build();
}

/** A car's lights in the air: two beams ahead, a trail behind; `uv`: across, along (0 at the lamp). */
function lightsGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const hue: number[] = [];
  const add = (g: BufferGeometry, trail: number) => {
    const flat = g.index ? g.toNonIndexed() : g;
    parts.push(flat);
    for (let i = 0; i < flat.getAttribute("position").count; i++) hue.push(trail);
  };
  for (const s of [-1, 1]) {
    // (A cone's own uv runs from its base, 0, to its tip, 1: turned round in the shader.)
    const cone = new ConeGeometry(0.2, 1.5, 10, 1, true);
    add(placed(cone, [s * 0.1, -0.06, -0.44 - 0.75], [Math.PI / 2 + 0.05, 0, 0]), 0);
  }
  for (const turn of [0, Math.PI / 2]) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array([-0.13, 0, 0, 0.13, 0, 0, 0, 0, 2.3]), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array([0, 1, 1, 1, 0.5, 0]), 2));
    add(placed(g, [0, 0.05, 0.42], [0, 0, turn]), 1);
  }
  const out = merged(parts);
  out.setAttribute("aTrail", new BufferAttribute(new Float32Array(hue), 1));
  return out;
}

const ROUTE = {
  head: /* glsl */ `
${PATHS_GLSL}
/** The way it follows, where on it at first, how much of it in a second. */
attribute vec3 aCar;
attribute vec3 aTint;
void along(inout vec3 place, inout vec3 facing) {
  int row = int(aCar.x + 0.5);
  float u = clamp(fract(aCar.y + uTime * aCar.z), 0.012, 0.955);
  vec3 at = pathAt(row, u);
  vec3 ahead = normalize(pathAt(row, u + 0.008) - pathAt(row, u - 0.008));
  vec3 next = normalize(pathAt(row, u + 0.04) - at);
  vec3 side = normalize(cross(ahead, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(side, ahead);
  // It banks into its turns, and rides the air.
  float bank = clamp(dot(next, side) * 2.6, -0.7, 0.7);
  vec3 lean = side * cos(bank) - up * sin(bank);
  up = cross(lean, ahead);
  at.y += 0.05 * sin(uTime * 1.3 + aCar.y * 40.0);
  place = at + lean * place.x + up * place.y - ahead * place.z;
  facing = lean * facing.x + up * facing.y - ahead * facing.z;
}
`,
  body: "along(place, facing);\n  if (color.g > 0.999) vPaint = aTint;",
};

/** The maglev, its head at z = 0, its nose towards -z: silver, a stripe of two colors, lit windows and who sits there. */
function trainGeometry(): BufferGeometry {
  const j = new Joinery();
  const silver: Paint = { ...PAINTS.white, color: new Color("#e4e8f0"), rough: 0.26, metal: 0.45 };
  const [W, LOW, TOP] = [0.25, 0.04, 0.68];
  for (let c = 0; c < CARS; c++) {
    const z0 = c * CAR + 0.05;
    const z1 = (c + 1) * CAR - 0.05;
    const first = c === 0;
    const last = c === CARS - 1;
    // The body under the windows, over them, between them.
    j.box(silver, [2 * W, 0.24, z1 - z0], [0, LOW + 0.12, (z0 + z1) / 2]);
    j.add(
      silver,
      loft([
        [z0, W, W - 0.09, 0.56, TOP],
        [z1, W, W - 0.09, 0.56, TOP],
      ]),
    );
    // On its roof: a ridge between two lines of light, its machines, its number.
    j.box(PAINTS.dark, [2 * W - 0.26, 0.03, z1 - z0 - 0.3], [0, TOP + 0.01, (z0 + z1) / 2]);
    for (const s of [-1, 1])
      j.box(lit("#22e4ff", 1.5), [0.012, 0.012, z1 - z0 - 0.3], [s * (W - 0.11), TOP + 0.012, (z0 + z1) / 2]);
    for (const dz of [-1.25, 1.25]) {
      j.box(PAINTS.grey, [0.24, 0.06, 0.7], [0, TOP + 0.05, (z0 + z1) / 2 + dz]);
      for (const e of [-0.18, 0.18])
        j.add(PAINTS.black, new CylinderGeometry(0.08, 0.08, 0.012, 12), [0, TOP + 0.085, (z0 + z1) / 2 + dz + e]);
    }
    for (const stroke of [...(GLYPHS["8"] ?? [])])
      j.add(
        lit("#ff2bd6", 1.8),
        tube(
          stroke.map(([a, b]) => new Vector3(b * 0.026 - 0.13, TOP + 0.03, (z0 + z1) / 2 - a * 0.026 + 0.13)),
          0.014,
          4,
        ),
      );
    j.box(PAINTS.black, [0.24, 0.3, 0.12], [0, 0.34, z0 - 0.05]);
    for (let k = 0; k < WINDOWS; k++) {
      const z = c * CAR + (k + 0.5) * WINDOW.pitch;
      const gap = WINDOW.pitch * (1 - WINDOW.open);
      j.box(silver, [2 * W, 0.3, gap], [0, 0.42, z - WINDOW.pitch / 2]);
      // Inside: lit; its ceiling lamp, seats, passengers against the light.
      const warm = c % 2 === 0;
      const light = warm ? "#ffd9a0" : "#cfe6ff";
      j.box(lit(light, 2.1), [0.02, 0.3, WINDOW.pitch * WINDOW.open], [W - 0.1, 0.42, z]);
      j.box(lit(light, 1.3), [0.1, 0.012, WINDOW.pitch * WINDOW.open], [W - 0.05, 0.285, z]);
      for (let q = 0; q < 2; q++) {
        if (hash(c, k, q, 3) > 0.56) continue;
        const pz = z + (q - 0.5) * 0.2 + (hash(c, k, q, 4) - 0.5) * 0.06;
        const tall = hash(c, k, q, 5) < 0.4 ? 0.06 : 0;
        j.box(PAINTS.rubber, [0.03, 0.14 + tall, 0.1], [W - 0.05, 0.35 + tall / 2, pz]);
        j.add(PAINTS.rubber, new SphereGeometry(0.036, 7, 6), [W - 0.05, 0.46 + tall, pz]);
      }
    }
    j.box(silver, [2 * W, 0.3, WINDOW.pitch * (1 - WINDOW.open)], [0, 0.42, z1]);
    // The stripe, the doors, the line's name.
    for (const s of [-1, 1]) {
      j.box(lit("#22e4ff", 2.6), [0.01, 0.026, z1 - z0], [s * (W + 0.004), 0.215, (z0 + z1) / 2]);
      j.box(lit("#ff2bd6", 2.6), [0.01, 0.016, z1 - z0], [s * (W + 0.004), 0.18, (z0 + z1) / 2]);
    }
    for (const dz of [0.16, CAR - 0.16]) j.box(PAINTS.grey, [2 * W + 0.012, 0.42, 0.016], [0, 0.31, c * CAR + dz]);
    [..."ZERO-G LINE"].forEach((ch, i) => {
      for (const stroke of GLYPHS[ch] ?? [])
        j.add(
          lit("#1c2a40", 0.2),
          tube(
            stroke.map(([a, b]) => new Vector3(W + 0.008, 0.135 - b * 0.0075, c * CAR + 2.1 - i * 0.1 - a * 0.0075)),
            0.007,
            4,
          ),
        );
    });
    // The nose of the first, the tail of the last.
    if (first || last) {
      const s = first ? -1 : 1;
      const z = first ? z0 : z1;
      const at = (d: number, w: number, y0: number, y1: number): [number, number, number, number, number] => [
        z + s * d,
        w,
        w * 0.8,
        y0,
        y1,
      ];
      const nose = [
        at(0, W, LOW, TOP),
        at(0.5, W * 0.96, LOW, 0.62),
        at(1, W * 0.8, LOW, 0.46),
        at(1.4, W * 0.5, LOW + 0.02, 0.24),
        at(1.55, W * 0.25, LOW + 0.04, 0.14),
      ];
      j.add(silver, loft(first ? nose.reverse() : nose));
      j.add(
        PAINTS.black,
        loft(
          [at(0.42, W * 0.6, 0.5, 0.66), at(0.86, W * 0.5, 0.4, 0.54), at(1.02, W * 0.4, 0.38, 0.45)].sort((a, b) => a[0] - b[0]),
        ),
      );
      for (const e of [-1, 1])
        j.box(lit(first ? "#fffaf0" : "#ff1a14", first ? 12 : 6), [0.07, 0.03, 0.03], [e * 0.09, 0.2, z + s * 1.42]);
    }
  }
  return j.build();
}

function droneGeometry(): BufferGeometry {
  const j = new Joinery();
  j.add(
    PAINTS.white,
    loft([
      [-0.17, 0.05, 0.03, -0.02, 0.03],
      [-0.05, 0.08, 0.06, -0.04, 0.06],
      [0.12, 0.08, 0.06, -0.04, 0.06],
      [0.2, 0.04, 0.03, -0.01, 0.04],
    ]),
  );
  for (const [a, b] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    j.box(PAINTS.dark, [0.2, 0.018, 0.025], [a * 0.13, 0.02, b * 0.12], [0, a * b * 0.75, 0]);
    j.add(PAINTS.dark, new TorusGeometry(0.095, 0.011, 5, 18), [a * 0.2, 0.025, b * 0.19], [Math.PI / 2, 0, 0]);
    j.add(PAINTS.grey, new CylinderGeometry(0.085, 0.085, 0.004, 14), [a * 0.2, 0.025, b * 0.19]);
    j.box(lit(a < 0 ? "#ff2a2a" : "#2a6bff", 6), [0.022, 0.022, 0.022], [a * 0.2, 0.005, b * 0.29]);
  }
  j.add(PAINTS.black, new SphereGeometry(0.045, 10, 8), [0, -0.05, -0.06]);
  j.add(lit("#eaf6ff", 10), new SphereGeometry(0.03, 8, 6), [0, -0.068, -0.07]);
  return j.build();
}

/** Light in the air: a cone from a lamp, brightest there. */
const GLOWING = /* glsl */ `
varying vec2 vUv;
varying vec3 vHue;
varying vec3 vNormal;
varying vec3 vSight;
void main() {
  float near = vUv.y;
  // (Under zero: flat, as bright whichever way it is seen.)
  float across = vHue.r < 0.0 ? 1.0 : abs(dot(normalize(vNormal), normalize(vSight)));
  gl_FragColor = vec4(abs(vHue) * near * near * across * across, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SPREAD = { additive: { transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide } } as const;

/**
 * The flying cars' ways: down the avenue then the canyons, or up them; a cross street that passes under our roof; a deep
 * one. Through no wall, no sign, no pillar: the tests measure it.
 */
export function carWays(plan: NeonPlan): Way[] {
  const { x0: L, x1: R, z0: far, z1 } = plan.roof;
  const mid = (far + z1) / 2;
  return [
    {
      points: [
        [R + 34, -3.4, far - 2.2],
        [R + 12, -2.3, far - 2.4],
        [R - 3, -1.5, far - 2.5],
        [L + 4, -1.5, far - 2.4],
        [L - 0.4, -2, far - 1.8],
        [L - 2.6, -2.9, far + 1.4],
        [L - 3.1, -3.6, mid - 2],
        [L - 2.9, -4.2, mid + 5],
        [L - 2.6, -5, mid + 14],
        [L - 2.4, -5.6, mid + 26],
      ],
    },
    {
      points: [
        [L - 4.6, -6.6, mid + 26],
        [L - 4.7, -6, mid + 13],
        [L - 4.9, -5.2, mid + 5],
        [L - 4.8, -4.4, mid - 2],
        [L - 4, -3.4, far + 2.4],
        [L - 1.6, -2.4, far - 0.9],
        [L + 3, -1.8, far - 1.5],
        [R - 3, -1.7, far - 1.5],
        [R + 10, -2.6, far - 1.6],
        [R + 34, -4, far - 1.4],
      ],
    },
    {
      points: [
        [R + 1.7, -5.4, mid + 26],
        [R + 1.8, -4.8, mid + 13],
        [R + 1.7, -4, mid + 5],
        [R + 1.6, -3.3, mid - 3],
        [R + 1.5, -2.8, far + 1.6],
        [R + 0.4, -2.5, far - 2.6],
        [L + 8, -2.3, far - 3.3],
        [L, -2.7, far - 2.9],
        [L - 9, -3.6, far - 2.7],
        [L - 34, -5, far - 2.6],
      ],
    },
    {
      points: [
        [R + 0.6, -6.6, far - 15.5],
        [R + 0.6, -6.3, far - 9],
        [R + 0.9, -6, far - 4],
        [R + 1.9, -6.2, far + 1.2],
        [R + 2, -7, mid - 2],
        [R + 2.2, -8, mid + 5],
        [R + 2.2, -9, mid + 26],
      ],
    },
    {
      points: [
        [R + 12.6, -13, mid + 26],
        [R + 12.5, -11.6, mid + 9],
        [R + 12.1, -9.6, mid - 0.4],
        [R + 9.6, -8.9, mid - 1.8],
        [R + 3, -8.7, mid - 1.8],
        [(L + R) / 2, -8.4, mid - 2.1],
        [L - 6, -8.7, mid - 2.5],
        [L - 12.6, -9.2, mid - 2.5],
        [L - 14.4, -10.6, mid - 0.4],
        [L - 14.4, -12, mid + 8],
        [L - 14.4, -13.5, mid + 26],
      ],
    },
    {
      points: [
        [L - 4.4, -11.5, mid + 26],
        [L - 4.3, -11.7, mid + 6],
        [L - 4.3, -12, mid - 3],
        [L - 4.4, -12.4, far + 0.6],
        [L - 5.6, -12.4, far - 2.8],
        [L - 7.2, -12.4, far - 4],
        [L - 12.4, -12.3, far - 4.2],
      ],
    },
  ];
}

export interface Traffic {
  objects: Object3D[];
  /** What the deck mirrors as well. */
  mirrored: Object3D[];
  /** What only the deck shows. */
  unseen: Object3D[];
  update(time: number): void;
  dispose(): void;
}

export function createTraffic(o: {
  plan: NeonPlan;
  air: Air;
  eye: { value: Vector3 };
  train: { uTrain: { value: Vector4 }; uTrainColor: { value: Color } };
  screens: Screens;
  amount: number;
  lamps: boolean;
  haze?: string;
}): Traffic {
  const { plan, air, eye } = o;
  const { roof, rail } = plan;
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x);
    return x;
  };
  const L = roof.x0;
  const R = roof.x1;
  const far = roof.z0;
  const mid = (roof.z0 + roof.z1) / 2;

  const paths = own(new Paths(carWays(plan)));
  const speeds = [3.6, 3.2, 3, 3.4, 5.2, 4.4];
  const counts = [9, 8, 8, 7, 7, 6].map((n) => Math.max(3, Math.round(n * o.amount)));
  const total = counts.reduce((a, b) => a + b, 0);
  const cars = new Float32Array(total * 3);
  const tints = new Float32Array(total * 3);
  const c = new Color();
  const led: { row: number; from: number; rate: number; lamp: number; color: Color }[] = [];
  let n = 0;
  counts.forEach((count, row) => {
    for (let k = 0; k < count; k++, n++) {
      const from = (k + 0.7 * hash(row, k, 31)) / count;
      const rate = (speeds[row] as number) / (paths.lengths[row] as number);
      cars.set([row, from, rate], n * 3);
      c.set(
        (["#c4ccd8", "#1e2230", "#8a1420", "#c98a12", "#1c4a6a", "#3a1c5a"] as const)[Math.floor(hash(row, k, 32) * 6)] as string,
      );
      tints.set([c.r, c.g, c.b], n * 3);
      // Some of those that pass near our roof carry a lamp of their own.
      if (o.lamps && row < 4 && k % 2 === 0 && led.length < 14) {
        const color = new Color(NEON[(row + k) % 2 ? 1 : 0] as string).lerp(new Color("#ffffff"), 0.45);
        led.push({
          row,
          from,
          rate,
          color,
          lamp: air.lamps.add({ at: { x: 0, y: -100, z: 0 }, color, power: 2.8, reach: 4.4, glow: 0.3 }),
        });
      }
    }
  });
  const instanced = (g: BufferGeometry): InstancedBufferGeometry => {
    const out = new InstancedBufferGeometry();
    for (const name of Object.keys(g.attributes)) out.setAttribute(name, g.getAttribute(name));
    out.setIndex(g.getIndex());
    out.setAttribute("aCar", new InstancedBufferAttribute(cars, 3));
    out.setAttribute("aTint", new InstancedBufferAttribute(tints, 3));
    out.instanceCount = total;
    return own(out);
  };
  const uPaths = { value: paths.texture };
  const carMaterial = own(cityworks(air, eye, { lamps: o.lamps, haze: o.haze, route: { ...ROUTE, uniforms: { uPaths } } }));
  const carMesh = new Mesh(instanced(own(carGeometry())), carMaterial);
  carMesh.frustumCulled = false;
  const lightMaterial = own(
    new ShaderMaterial({
      ...SPREAD.additive,
      vertexShader: /* glsl */ `
uniform float uTime;
attribute float aTrail;
varying vec2 vUv;
varying vec3 vHue;
varying vec3 vNormal;
varying vec3 vSight;
${ROUTE.head}
void main() {
  vec3 place = position;
  vec3 facing = normal;
  along(place, facing);
  vUv = uv;
  vNormal = facing;
  int k = int(aCar.x + aCar.y * 37.0) & 3;
  vec3 hue = k == 0 ? vec3(1.0, 0.03, 0.66) : k == 1 ? vec3(0.02, 0.78, 1.0) : k == 2 ? vec3(1.0, 0.1, 0.05) : vec3(0.3, 0.14, 1.0);
  vHue = aTrail > 0.5 ? -hue * 0.75 : vec3(1.0, 0.93, 0.8) * 0.3;
  vec4 world = modelMatrix * vec4(place, 1.0);
  vSight = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
      fragmentShader: GLOWING,
      uniforms: { uTime: air.uniforms.uTime, uPaths },
    }),
  );
  const carLights = new Mesh(instanced(own(lightsGeometry())), lightMaterial);
  carLights.frustumCulled = false;
  carLights.renderOrder = 8;

  // The maglev, the drones.
  const works = own(cityworks(air, eye, { lamps: o.lamps, haze: o.haze }));
  const trainMesh = new Mesh(own(trainGeometry()), works);
  trainMesh.position.set(rail.x, rail.y, 0);
  trainMesh.frustumCulled = false;
  const headlamp = air.lamps.add({ at: { x: 0, y: -100, z: 0 }, color: "#fff4e0", power: 9, reach: 7, glow: 0.7 });
  const plane = rail.x + 0.26;
  const droneShape = own(droneGeometry());
  const coneShape = own(new ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0));
  const coneMaterial = own(
    new ShaderMaterial({
      ...SPREAD.additive,
      vertexShader: /* glsl */ `
varying vec2 vUv;
varying vec3 vHue;
varying vec3 vNormal;
varying vec3 vSight;
void main() {
  vUv = uv;
  vHue = vec3(0.8, 0.93, 1.0) * 0.2;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vNormal = mat3(modelMatrix) * normal;
  vSight = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
      fragmentShader: GLOWING,
    }),
  );
  const drones = [
    { x: L - 1.75, y: 1.15, z: mid - 1.6, roam: 3.4, side: 1, phase: 0 },
    { x: R + 1.35, y: 1.05, z: mid - 3, roam: 3, side: -1, phase: 2.4 },
  ].map((d) => {
    const body = new Mesh(droneShape, works);
    const cone = new Mesh(coneShape, coneMaterial);
    cone.renderOrder = 9;
    const lamp = air.lamps.add({ at: { x: d.x, y: d.y, z: d.z }, color: "#ff2a2a", power: 1.5, reach: 2.6, glow: 0.3 });
    return { ...d, body, cone, lamp };
  });

  // The airship: only the deck shows it, high over the avenue.
  const hull = new Joinery();
  hull.add(PAINTS.dark, new SphereGeometry(1, 24, 12), [0, 0, 0], [0, 0, 0], [6.4, 1.6, 1.6]);
  hull.box(PAINTS.steel, [2.2, 0.5, 0.7], [0, -1.75, 0]);
  for (const a of [0, 1, 2, 3])
    hull.box(
      PAINTS.steel,
      [1.5, 1.5, 0.08],
      [5.4, Math.cos((a * Math.PI) / 2) * 1.1, Math.sin((a * Math.PI) / 2) * 1.1],
      [(a * Math.PI) / 2, 0, 0],
    );
  hull.box(lit("#22e4ff", 2.5), [9.4, 0.06, 0.06], [0, -0.35, 1.62]);
  const airship = new Mesh(own(hull.build()), own(cityworks(air, eye, { lamps: false, haze: o.haze })));
  const banner = new Mesh(own(bannerGeometry()), o.screens.mesh.material);
  banner.position.set(0, 0.42, 1.66);
  airship.add(banner);

  // The searchlights: two that search the great towers from the roofs below, two far off that only draw on the clouds.
  const search = [
    {
      at: new Vector3(L - 7.1, -6.9, mid + 1.4),
      to: new Vector3(L - 5.2, -3.6, far - 5),
      wide: [3.6, 3.4],
      rate: 0.23,
      color: "#cfe9ff",
      power: 5,
    },
    {
      at: new Vector3(R + 6.2, -8.9, mid + 1.5),
      to: new Vector3(R + 5.4, -4.6, far - 5),
      wide: [3.4, 3],
      rate: 0.19,
      color: "#ffd9f2",
      power: 4.4,
    },
    {
      at: new Vector3(L - 9, -20, far - 26),
      to: new Vector3(L + 4, 40, far - 40),
      wide: [24, 10],
      rate: 0.11,
      color: "#9fd8ff",
      power: 6,
    },
    {
      at: new Vector3(R + 6, -20, far - 30),
      to: new Vector3(R - 8, 40, far - 40),
      wide: [26, 9],
      rate: 0.14,
      color: "#ff9fe0",
      power: 6,
    },
  ];
  search.slice(0, 2).forEach((s) => {
    air.lamps.add({ at: s.at, color: s.color, power: 5, reach: 3.4, glow: 0.9 });
  });
  const { uBeamAt, uBeamTo, uBeamColor, uSpotAt, uSpotTo, uSpotColor } = air.uniforms;
  for (let i = 0; i < BEAMS; i++) {
    const s = search[i] as (typeof search)[number];
    (uBeamAt.value[i] as Vector4).set(s.at.x, s.at.y, s.at.z, i < 2 ? 0.085 : 0.06);
    (uBeamColor.value[i] as Color).set(s.color).multiplyScalar(s.power);
  }

  const at = new Vector3();
  const sight = new Vector3();
  /**
   * A lamp goes a little behind what carries it, as the viewer sees it: its halo surrounds the car, which it does not
   * burn, and it lights what stands beyond.
   */
  const hang = (lamp: number, by: number) => {
    sight.copy(at).sub(eye.value).normalize();
    air.lamps.move(lamp, at.x + sight.x * by, at.y + sight.y * by, at.z + sight.z * by);
  };
  const q = new Quaternion();
  const down = new Vector3(0, -1, 0);
  const to = new Vector3();
  const aim = new Vector3();
  const police = [new Color("#ff2030"), new Color("#2a5bff")];
  return {
    objects: [carMesh, carLights, trainMesh, ...drones.flatMap((d) => [d.body, d.cone])],
    mirrored: [carMesh, carLights, trainMesh, ...drones.map((d) => d.body)],
    unseen: [airship],
    update(time) {
      for (const v of led) {
        const u = v.from + time * v.rate;
        const w = u - Math.floor(u);
        paths.at(v.row, Math.min(0.955, Math.max(0.012, w)), at);
        // (At the ends of its way it waits, out of sight: its light out.)
        hang(v.lamp, 0.6);
        air.lamps.shine(v.lamp, w > 0.02 && w < 0.95 ? 1 : 0);
      }
      const head = trainAt(plan, time);
      trainMesh.visible = head !== null;
      const { uTrain, uTrainColor } = o.train;
      const near = head !== null && head < roof.z1 + 9 && head + TRAIN_LENGTH > roof.z0 - 9;
      if (head !== null) {
        trainMesh.position.z = head;
        air.lamps.move(headlamp, rail.x, rail.y + 0.3, head - 1.9);
        uTrain.value.set(plane, rail.y + 0.42, head, head + TRAIN_LENGTH);
      }
      air.lamps.shine(headlamp, head !== null ? 1 : 0);
      if (near) uTrainColor.value.set("#ffe0b4").multiplyScalar(1.15);
      else uTrainColor.value.setRGB(0, 0, 0);

      drones.forEach((d, i) => {
        const z = d.z + d.roam * Math.sin(time * 0.17 + d.phase);
        const drift = 0.22 * Math.sin(time * 0.6 + d.phase);
        at.set(d.x + drift, d.y + 0.09 * Math.sin(time * 1.6 + d.phase), z);
        d.body.position.copy(at);
        d.body.rotation.set(
          0.12 * Math.cos(time * 0.17 + d.phase),
          d.side * -1.2 + 0.5 * Math.sin(time * 0.31 + d.phase),
          0.06 * Math.sin(time * 1.1),
        );
        // Its beam searches the deck.
        aim.set(
          d.x + d.side * (3 + 1.5 * Math.sin(time * 0.43 + d.phase)),
          plan.deck,
          z + 1.7 * Math.sin(time * 0.29 + d.phase * 2),
        );
        at.y -= 0.07;
        to.copy(aim).sub(at);
        const reach = to.length();
        to.divideScalar(reach);
        (uSpotAt.value[i] as Vector4).set(at.x, at.y, at.z, 0.2);
        (uSpotTo.value[i] as Vector3).copy(to);
        (uSpotColor.value[i] as Color).set("#dcefff").multiplyScalar(5.5);
        q.setFromUnitVectors(down, to);
        d.cone.position.copy(at);
        d.cone.quaternion.copy(q);
        d.cone.scale.set(reach * 0.2, reach * 0.98, reach * 0.2);
        // Its two lights in turn.
        const flash = Math.floor(time * 2.6 + i) % 2;
        at.copy(d.body.position);
        hang(d.lamp, 0.55);
        air.lamps.tint(d.lamp, police[flash] as Color, (time * 2.6 + i) % 1 < 0.7 ? 2.2 : 0.3);
      });
      // Now and then an airship's beam, from out of sight, crosses the pad.
      const pass = (time % 47) / 11;
      (uSpotAt.value[2] as Vector4).set(L - 4 + pass * 5, 9, far - 6, 0.12);
      to.set(L + 3 + pass * (R - L - 6), 0, mid + 3.4 * Math.sin(pass * 3))
        .sub(at.set(L - 4 + pass * 5, 9, far - 6))
        .normalize();
      (uSpotTo.value[2] as Vector3).copy(to);
      (uSpotColor.value[2] as Color)
        .set("#bfe2ff")
        .multiplyScalar(pass < 1 ? 26 * Math.sin(Math.PI * Math.min(1, pass)) ** 0.5 : 0);

      search.forEach((s, i) => {
        to.copy(s.to).sub(s.at);
        to.x += (s.wide[0] as number) * Math.sin(time * s.rate + i * 2);
        to.y += (s.wide[1] as number) * Math.sin(time * s.rate * 1.37 + i);
        (uBeamTo.value[i] as Vector3).copy(to.normalize());
      });
      const cross = ((time / 70) % 1) * 2 - 1;
      airship.position.set(cross * (R + 26), 19.5 + 0.5 * Math.sin(time * 0.2), far - 2.5);
    },
    dispose() {
      for (const x of owned) x.dispose();
    },
  };
}

/** The airship's screen, as the city's (`screens.ts`). */
function bannerGeometry(): BufferGeometry {
  const [w, h] = [6.6, 1.7];
  const out = new BufferGeometry();
  out.setAttribute(
    "position",
    new BufferAttribute(new Float32Array([-w / 2, h / 2, 0, w / 2, h / 2, 0, w / 2, -h / 2, 0, -w / 2, -h / 2, 0]), 3),
  );
  out.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0.3, 1, 0.3, 1, 1, 0, 1]), 2));
  out.setAttribute("aScreen", new BufferAttribute(new Float32Array([w, h, 3, 0, w, h, 3, 0, w, h, 3, 0, w, h, 3, 0]), 4));
  out.setIndex([0, 3, 2, 0, 2, 1]);
  return out;
}
