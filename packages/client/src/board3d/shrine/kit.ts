/**
 * Geometry for the shrine's buildings (PLAN-X X2, PLAN-Z): a few shapes of Japanese architecture built from numbers,
 * merged so that a building costs a draw call or two: what is painted carries its color, its gloss, its metal and its
 * glow at each vertex (`Paint`), and shares one material (`lacquerwork`).
 */
import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  Euler,
  BufferGeometry as Geometry,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Night } from "./night";
import { hash } from "./noise";
import { surface } from "./surface";

export type Triple = [number, number, number];

/** A geometry moved, turned (radians, XYZ) and scaled into place (it is changed, and returned). */
export function placed(g: BufferGeometry, at: Triple, turn: Triple = [0, 0, 0], scale: Triple = [1, 1, 1]): BufferGeometry {
  const m = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale));
  return g.applyMatrix4(m);
}

/** One geometry from several (each with position, normal and uv; they are disposed). */
export function merged(parts: BufferGeometry[]): BufferGeometry {
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  for (const p of parts) p.dispose();
  const out = mergeGeometries(flat) as BufferGeometry;
  for (const p of flat) p.dispose();
  return out;
}

/** How a part is painted: its color, its roughness, its metal, the light it gives (times its color), the snow it takes. */
export interface Paint {
  color: Color;
  rough: number;
  metal: number;
  glow: number;
  /** The share of the winter's snow it holds (0: swept, under a roof). */
  snow: number;
}

const paint = (color: string, rough: number, metal = 0, glow = 0, snow = 1): Paint => ({
  color: new Color(color),
  rough,
  metal,
  glow,
  snow,
});

/** The same paint where no snow falls. */
export const swept = (p: Paint): Paint => ({ ...p, snow: 0 });

export const PAINTS = {
  /** Shrine vermilion (shu-iro), lacquered. */
  red: paint("#c0341a", 0.34),
  redDark: paint("#7d2213", 0.45),
  black: paint("#0f0d0c", 0.28),
  plaster: paint("#d9d2c2", 0.9),
  wood: paint("#5b4330", 0.62),
  woodDark: paint("#2a1c13", 0.6),
  bronze: paint("#8a6a35", 0.34, 0.9),
  gold: paint("#d9a441", 0.26, 0.95),
  iron: paint("#1d1c1b", 0.5, 0.7),
  straw: paint("#c4a668", 0.95),
  paper: paint("#efe9dc", 0.85),
  stone: paint("#77736b", 0.85),
  tile: paint("#39404a", 0.42, 0.15),
  /** Paper lit from behind. */
  window: paint("#ff9d48", 0.8, 0, 2.1, 0),
  snow: paint("#dfe7f2", 0.8),
} satisfies Record<string, Paint>;

/** A geometry painted (its vertices carry the paint). */
export function painted(g: BufferGeometry, p: Paint): BufferGeometry {
  const n = g.getAttribute("position").count;
  const color = new Float32Array(n * 3);
  const finish = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    color.set([p.color.r, p.color.g, p.color.b], i * 3);
    finish.set([p.rough, p.metal, p.glow, p.snow], i * 4);
  }
  g.setAttribute("color", new BufferAttribute(color, 3));
  g.setAttribute("aFinish", new BufferAttribute(finish, 4));
  return g;
}

/** Parts painted and gathered, for one mesh. */
export class Joinery {
  private parts: BufferGeometry[] = [];

  add(p: Paint, g: BufferGeometry, at?: Triple, turn?: Triple, scale?: Triple): this {
    this.parts.push(painted(at ? placed(g, at, turn, scale) : g, p));
    return this;
  }

  /** A box, by its size and its middle. */
  box(p: Paint, size: Triple, at: Triple, turn?: Triple): this {
    return this.add(p, new BoxGeometry(...size), at, turn);
  }

  /** All of another's parts, moved (they go with it). */
  take(other: Joinery, m: Matrix4): this {
    for (const g of other.parts) this.parts.push(g.applyMatrix4(m));
    other.parts = [];
    return this;
  }

  /** The same parts again (a side of a roof, a post of a row). */
  copy(): Joinery {
    const c = new Joinery();
    c.parts = this.parts.map((g) => g.clone());
    return c;
  }

  build(): BufferGeometry {
    const g = merged(this.parts);
    this.parts = [];
    return g;
  }
}

/** The material of what is painted: lacquer, plaster, metal, paper lit from inside. `flame`: how strongly it glows now. */
export function lacquerwork(night: Night, o: { snow: number; flame: { value: number } }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uFlame = o.flame;
    shader.vertexShader = `attribute vec4 aFinish;\nvarying vec4 vFinish;\n${shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvFinish = aFinish;",
    )}`;
    shader.fragmentShader = `uniform float uFlame;\nvarying vec4 vFinish;\n${shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        // Weathered: stone, wood and plaster uneven, the lacquer hardly.
        `#include <color_fragment>
  vec4 kWorn = texture2D(uNoise, vPlace.xz * 0.23 + vPlace.y * vec2(0.31, 0.17));
  diffuseColor.rgb *= mix(1.0, 0.62 + 0.42 * kWorn.g + 0.36 * kWorn.b, smoothstep(0.3, 0.8, vFinish.x));`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vFinish.x;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vFinish.y;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vFinish.z * uFlame;",
      )}`;
  };
  m.customProgramCacheKey = () => "shrine-lacquer";
  return surface(m, night, { snow: o.snow, held: "vFinish.w", wet: true });
}

/**
 * A beam along x, `length` long, its ends curving up by `lift` (the sori of a torii's lintel, of eaves), the curve
 * mostly near the ends.
 */
export function curvedBeam(length: number, height: number, depth: number, lift: number, segments = 24): BufferGeometry {
  const g = new BoxGeometry(length, height, depth, segments, 1, 1);
  const pos = g.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.abs(pos.getX(i)) / (length / 2);
    pos.setY(i, pos.getY(i) + lift * t ** 3);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Snow lying along a beam (x, `length` long, `width` across), following its curve: a rounded, uneven ridge; `whole`: the
 * share of the beam it still covers (it has slid off the rest).
 */
export function snowRidge(length: number, width: number, thick: number, lift = 0, seed = 1, whole = 1): BufferGeometry {
  const along = Math.max(6, Math.round(length * 7));
  const across = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= along; i++) {
    const u = i / along;
    const x = (u - 0.5) * length;
    const t = Math.abs(u - 0.5) * 2;
    // Rounded off at both ends, thicker and thinner along the way, slipped a little to one side.
    const patch = x / 0.62 + 40;
    const k = Math.floor(patch);
    const f = patch - k;
    const lay = hash(k, seed, 11) + (hash(k + 1, seed, 11) - hash(k, seed, 11)) * f * f * (3 - 2 * f);
    const left = whole >= 1 ? 1 : Math.min(1, Math.max(0, (whole + 0.1 - lay) / 0.2));
    const end = Math.sqrt(Math.max(0, 1 - t ** 14)) * Math.sqrt(left);
    const h = thick * end * (0.75 + 0.5 * hash(i >> 1, seed));
    const slip = (hash(i >> 1, seed, 3) - 0.5) * width * 0.12;
    for (let j = 0; j <= across; j++) {
      const a = (j / across) * Math.PI;
      const w = (width / 2) * (0.94 + 0.12 * hash(i >> 1, j, seed));
      positions.push(
        x,
        Math.sin(a) ** 0.7 * h + lift * t ** 3,
        -Math.cos(a) * w * (whole < 1 ? end : 0.4 + 0.6 * end) + slip * Math.sin(a),
      );
      uvs.push(x, j / across);
    }
  }
  for (let i = 0; i < along; i++)
    for (let j = 0; j < across; j++) {
      const a = i * (across + 1) + j;
      const b = a + across + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new Geometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // Where there is no snow left, the ridge has no width: a normal all the same (a shader normalizes it).
  const normals = g.getAttribute("normal");
  for (let i = 0; i < normals.count; i++) if (!normals.getX(i) && !normals.getY(i) && !normals.getZ(i)) normals.setY(i, 1);
  return g;
}

/** The shape of a square Japanese roof: from the walls' top up to its peak. */
export interface RoofShape {
  /** Half the width at the eaves, and where the roof meets what it carries (0: a peak). */
  eave: number;
  inner: number;
  /** Rise from the eaves to the inner ring. */
  height: number;
  /** How far the corners sweep up. */
  lift: number;
}

/** A point of the roof: `s` from the inner ring (0) to the eaves (1), `t` across a side (-1 to 1); y from the eaves. */
export function roofPoint(o: RoofShape, s: number, t: number): { half: number; y: number } {
  const half = o.inner + (o.eave - o.inner) * s;
  // Concave: steep under the peak, flattening towards the eaves; the corners swept up.
  const y = o.height * (1 - s) ** 1.45 + o.lift * s ** 3 * Math.abs(t) ** 5 + o.lift * 0.12 * s * s * t * t;
  return { half, y };
}

const TURNS = [0, 1, 2, 3].map((k) => (k * Math.PI) / 2);

/** One side's surface (facing +z), `over` above the slope, from `s0` to `s1`; its underside with `down`. */
function slope(
  o: RoofShape,
  s0: number,
  s1: number,
  over: (s: number, t: number) => number,
  rows: number,
  cols: number,
  down = false,
) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const s = s0 + ((s1 - s0) * i) / rows;
    for (let j = 0; j <= cols; j++) {
      const t = (j / cols) * 2 - 1;
      const { half, y } = roofPoint(o, s, t);
      positions.push(t * half, y + over(s, t), half);
      uvs.push(t * half, s);
    }
  }
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + cols + 1;
      if (down) index.push(a, a + 1, b, a + 1, b + 1, b);
      else index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new Geometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A tube following points, `r` thick, `sides` around (half a tube with `half`). */
export function tube(points: Vector3[], r: number | ((u: number) => number), sides = 6, half = false): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const up = new Vector3(0, 1, 0);
  const way = new Vector3();
  const side = new Vector3();
  const top = new Vector3();
  points.forEach((p, i) => {
    way
      .copy(points[Math.min(points.length - 1, i + 1)] as Vector3)
      .sub(points[Math.max(0, i - 1)] as Vector3)
      .normalize();
    side.crossVectors(way, up);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    top.crossVectors(side, way).normalize();
    const u = i / Math.max(1, points.length - 1);
    const radius = typeof r === "number" ? r : r(u);
    for (let j = 0; j <= sides; j++) {
      const a = half ? (j / sides) * Math.PI : (j / sides) * 2 * Math.PI;
      const c = Math.cos(a) * radius;
      const s = Math.sin(a) * radius;
      positions.push(p.x + side.x * c + top.x * s, p.y + side.y * c + top.y * s, p.z + side.z * c + top.z * s);
      uvs.push(j / sides, u);
    }
  });
  for (let i = 0; i < points.length - 1; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new Geometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * A square roof of kawara: its slab, the rounded rows of tiles running down each side to their round caps, the ridges
 * on its corners sweeping up, the dark underside, a wind bell at each corner; in winter the snow on it, thick, its edge
 * uneven, the rows showing below it. Its eaves at y = 0.
 */
export function tiledRoof(j: Joinery, o: RoofShape, at: Triple, snow: number, seed: number): void {
  const m = new Matrix4();
  const side = new Joinery();
  const rows = Math.max(5, Math.round((o.eave * 2) / 0.125));
  side.add(
    PAINTS.tile,
    slope(o, 0, 1, () => 0, 7, 10),
  );
  side.add(
    PAINTS.woodDark,
    slope(o, 0, 1, () => -0.045, 3, 10, true),
  );
  // The eave's edge, vermilion under the tiles.
  const edge: Vector3[] = [];
  for (let k = 0; k <= 12; k++) {
    const t = (k / 12) * 2 - 1;
    const { half, y } = roofPoint(o, 1, t);
    edge.push(new Vector3(t * half, y - 0.022, half - 0.004));
  }
  side.add(PAINTS.redDark, tube(edge, 0.021, 4));
  for (let r = 0; r < rows; r++) {
    const x = ((r + 0.5) / rows) * 2 * o.eave - o.eave;
    // From the eaves up to the corner's ridge (or the wall): where the side is as wide as the row is far out.
    const from = Math.max(0.04, (Math.abs(x) - o.inner) / (o.eave - o.inner));
    if (from > 0.93) continue;
    const line: Vector3[] = [];
    for (let k = 0; k <= 5; k++) {
      const s = from + (1.008 - from) * (k / 5);
      const half = o.inner + (o.eave - o.inner) * s;
      line.push(new Vector3(x, roofPoint(o, Math.min(1, s), Math.min(1, Math.max(-1, x / half))).y + 0.004, half));
    }
    side.add(PAINTS.tile, tube(line, 0.026, 4, true));
    // Its cap, round, at the eaves.
    const last = line[line.length - 1] as Vector3;
    side.box(PAINTS.tile, [0.046, 0.042, 0.016], [last.x, last.y + 0.004, last.z + 0.004]);
  }
  // The ridge on this side's right corner.
  const ridge: Vector3[] = [];
  for (let k = 0; k <= 7; k++) {
    const s = k / 7;
    const { half, y } = roofPoint(o, s, 1);
    const out = half + (k === 7 ? 0.035 : 0);
    ridge.push(new Vector3(out, y + 0.028 + (k === 7 ? 0.03 : 0), out));
  }
  side.add(
    PAINTS.tile,
    tube(ridge, (u) => 0.042 - 0.008 * u, 6),
  );
  const tip = ridge[ridge.length - 1] as Vector3;
  side.box(PAINTS.tile, [0.07, 0.09, 0.05], [tip.x - 0.03, tip.y + 0.012, tip.z - 0.03], [0, Math.PI / 4, 0]);
  side.box(PAINTS.bronze, [0.028, 0.05, 0.028], [tip.x - 0.02, tip.y - 0.12, tip.z - 0.02]);
  if (snow > 0) {
    const thick = 0.05 * snow;
    side.add(
      PAINTS.snow,
      slope(
        o,
        0,
        0.9,
        // Thick on the slope, thin and wavy where it ends above the last tiles.
        (s, t) => {
          const wave = 0.5 + 0.5 * Math.sin(t * 9 + seed * 1.7) * Math.sin(t * 23 + seed);
          return 0.012 + thick * (1 - Math.max(0, (s - 0.62 - 0.12 * wave) / 0.28) ** 2 * 1.5) * (1 - 0.4 * Math.abs(t) ** 8);
        },
        8,
        16,
      ),
    );
  }
  // The four sides: the same one, turned.
  for (const turn of TURNS) {
    const copy = side.copy();
    j.take(copy, m.makeRotationY(turn).setPosition(...at));
  }
}
