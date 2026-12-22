/**
 * Geometry for the dioramas (PLAN-X, PLAN-Z, PLAN-AA): shapes placed and merged so that a building costs a draw call or
 * two. What is painted carries its color, its gloss, its metal, its glow and what it holds of the sky's snow or rain at
 * each vertex (`Paint`), and shares one material: the shrine's `lacquerwork`, the city's `metalwork`.
 */
import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  type Color,
  Euler,
  BufferGeometry as Geometry,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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

/** How a part is painted: its color, its roughness, its metal, the light it gives (times its color), what it holds. */
export interface Paint {
  color: Color;
  rough: number;
  metal: number;
  glow: number;
  /** The share it holds of what falls from the sky: the shrine's snow, the city's rain (0: swept, under a roof). */
  cover: number;
}

/** A geometry painted (its vertices carry the paint). */
export function painted(g: BufferGeometry, p: Paint): BufferGeometry {
  const n = g.getAttribute("position").count;
  const color = new Float32Array(n * 3);
  const finish = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    color.set([p.color.r, p.color.g, p.color.b], i * 3);
    finish.set([p.rough, p.metal, p.glow, p.cover], i * 4);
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

  get empty(): boolean {
    return this.parts.length === 0;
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
