/**
 * The hall dressed for the season (PLAN-AB), by the real date as the shrine: garlands along the mantel and over the bar, a
 * wreath at the foot of each candelabrum, a corner of its own beyond the great table and something at the bard's side.
 * Winter brings fir, holly and a tree with its candles; spring, blossom; summer, pennants and sunflowers; autumn, leaves,
 * wheat and lanterns cut out of pumpkins.
 */
import { BufferAttribute, ConeGeometry, BufferGeometry as Geometry, Matrix4, Vector3 } from "three";
import { Joinery, type Paint, tube } from "../common/kit";
import { hash } from "../common/noise";
import type { Season } from "../diorama";
import type { Candles } from "./candles";
import { stand } from "./furniture";
import { ball, block, cloth, lit, PAINTS, paint, post, turned } from "./kit";
import type { TavernPlan } from "./plan";

const leaf = (color: string): Paint => paint(color, 0.7, 0, 0, 3);
const FIR = [leaf("#2f6e3e"), leaf("#3d8449"), leaf("#245632")] as const;
const GREEN = [leaf("#3f6a28"), leaf("#55822f"), leaf("#2f5522")] as const;
const FALLEN = [leaf("#a8481a"), leaf("#c47a1c"), leaf("#7c2416"), leaf("#8a6a1e")] as const;
const PETALS = [paint("#f0b8c8", 0.7), paint("#f6efe0", 0.7), paint("#e8c848", 0.7), paint("#c86a9a", 0.7)] as const;
const PENNANTS = [cloth("#a8322a"), cloth("#d8a838"), cloth("#2c5a8a"), cloth("#3f7a4a"), cloth("#e0d2ac")] as const;
const BERRY = paint("#b01a16", 0.3);
const one = <T>(list: readonly T[], a: number, b: number, c: number): T => list[Math.floor(hash(a, b, c) * list.length)] as T;

/** A pointed leaf, flat, `long` from its stalk, `wide` for its length. */
function blade(w: Joinery, p: Paint, at: Vector3, turn: [number, number, number], long: number, wide = 0.3): void {
  const g = new Geometry();
  const k = long * wide;
  const v = [0, 0, 0, k, 0.012, long * 0.45, 0, 0.02, long, 0, 0, 0, 0, 0.02, long, -k, 0.012, long * 0.45];
  g.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(12), 2));
  g.computeVertexNormals();
  w.add(p, g, [at.x, at.y, at.z], turn);
  // (Its other face: the works' material shows one side only.)
  const back = new Geometry();
  const b = [0, 0, 0, 0, 0.02, long, k, 0.012, long * 0.45, 0, 0, 0, -k, 0.012, long * 0.45, 0, 0.02, long];
  back.setAttribute("position", new BufferAttribute(new Float32Array(b), 3));
  back.setAttribute("uv", new BufferAttribute(new Float32Array(12), 2));
  back.computeVertexNormals();
  w.add(p, back, [at.x, at.y, at.z], turn);
}

function flower(w: Joinery, at: Vector3, r: number, seed: number): void {
  const p = one(PETALS, seed, 1, 61);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + seed;
    ball(w, p, r * 0.55, [at.x + Math.cos(a) * r * 0.6, at.y + 0.004, at.z + Math.sin(a) * r * 0.6], [1, 0.4, 1], undefined, 5);
  }
  ball(w, paint("#d89a20", 0.6), r * 0.36, [at.x, at.y + r * 0.25, at.z], undefined, undefined, 5);
}

/** Greenery of the season along a line. `thick`: how far it spreads. */
export function garland(w: Joinery, line: Vector3[], season: Season, thick: number, seed: number): void {
  const way = new Vector3();
  let n = seed * 100;
  for (let s = 0; s < line.length - 1; s++) {
    const [a, b] = [line[s] as Vector3, line[s + 1] as Vector3];
    const long = a.distanceTo(b);
    way.copy(b).sub(a).normalize();
    const heading = Math.atan2(way.x, way.z);
    if (season === "summer") {
      // Pennants on a cord.
      w.add(PAINTS.parchment, tube([a, b], 0.008, 5));
      const count = Math.max(1, Math.round(long / (thick * 1.7)));
      for (let i = 0; i < count; i++, n++) {
        const at = a.clone().lerp(b, (i + 0.5) / count);
        const k = thick * 0.72;
        const flag = new Geometry();
        const v = [-k, 0, 0, 0, -thick * 1.7, 0.02, k, 0, 0, -k, 0, 0, k, 0, 0, 0, -thick * 1.7, 0.02];
        flag.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
        flag.setAttribute("uv", new BufferAttribute(new Float32Array(12), 2));
        flag.computeVertexNormals();
        w.add(PENNANTS[n % PENNANTS.length] as Paint, flag, [at.x, at.y, at.z], [0, heading - Math.PI / 2, 0]);
      }
      continue;
    }
    const step = thick * 0.42;
    for (let d = 0; d < long; d += step, n++) {
      const at = a.clone().addScaledVector(way, d);
      const spread = thick * 0.45;
      const off = new Vector3(hash(n, 1, 62) - 0.5, hash(n, 2, 62) - 0.5, hash(n, 3, 62) - 0.5).multiplyScalar(spread);
      at.add(off);
      const turn = hash(n, 4, 62) * 6.28;
      if (season === "winter") {
        // Fir twigs, both ways; berries; small lights.
        for (const k of [0, 1])
          w.add(
            one(FIR, n, k, 63),
            new ConeGeometry(thick * 0.24, thick * 1.5, 5),
            [at.x, at.y, at.z],
            [1.2 + 0.7 * (hash(n, 5 + k, 62) - 0.5), turn + k * 2.4, 0.5 * (hash(n, 7 + k, 62) - 0.5)],
          );
        if (n % 3 === 0) ball(w, BERRY, thick * 0.17, [at.x, at.y + thick * 0.4, at.z + thick * 0.2], undefined, undefined, 6);
        if (n % 5 === 0)
          ball(w, lit("#ffcf7a", 3.4), thick * 0.12, [at.x, at.y + thick * 0.5, at.z + thick * 0.35], undefined, undefined, 5);
      } else {
        const greens = season === "spring" ? GREEN : FALLEN;
        const [size, wide] = season === "spring" ? [0.95, 0.3] : [1.15, 0.46];
        for (const k of [0, 1])
          blade(
            w,
            one(greens, n, k, 64),
            at,
            [0.35 - 0.9 * hash(n, 8 + k, 62), turn + k * 2.6, 0],
            thick * (size + 0.5 * hash(n, 10, 62)),
            wide,
          );
        if (season === "spring" && n % 2 === 0) flower(w, at.clone().setY(at.y + thick * 0.42), thick * 0.4, n);
        if (season === "autumn" && n % 6 === 0)
          ball(
            w,
            paint(n % 4 ? "#c8661a" : "#7a2030", 0.45),
            thick * 0.3,
            [at.x, at.y + thick * 0.3, at.z + thick * 0.25],
            [1, 0.8, 1],
            undefined,
            7,
          );
      }
    }
  }
}

/** The same around a foot. */
export function wreath(w: Joinery, at: Vector3, r: number, season: Season, seed: number): void {
  // (Pennants lie badly in a ring: summer has flowers there.)
  const line: Vector3[] = [];
  for (let i = 0; i <= 14; i++)
    line.push(new Vector3(at.x + Math.cos((i / 14) * 6.2832) * r, at.y + 0.03, at.z + Math.sin((i / 14) * 6.2832) * r));
  garland(w, line, season === "summer" ? "spring" : season, 0.075, seed);
}

/** A pumpkin, its face cut out and lit when `face`. */
function pumpkin(w: Joinery, x: number, y: number, z: number, r: number, turn: number, face: boolean): void {
  const p = new Joinery();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    ball(
      p,
      paint(i % 2 ? "#c8661a" : "#b85a14", 0.5),
      r * 0.62,
      [Math.cos(a) * r * 0.42, r * 0.74, Math.sin(a) * r * 0.42],
      [1, 1.18, 1],
      undefined,
      9,
    );
  }
  post(p, leaf("#4a5a24"), r * 0.09, r * 0.15, r * 0.4, [0, r * 1.55, 0], [0.2, 0, 0.1], 6);
  if (face) {
    const glow = lit("#ffb02e", 6);
    for (const s of [-1, 1])
      p.add(glow, new ConeGeometry(r * 0.17, r * 0.24, 3), [s * r * 0.34, r * 0.98, r * 0.93], [0, Math.PI, 0]);
    for (let i = 0; i < 5; i++)
      p.box(
        glow,
        [r * 0.15, r * (i % 2 ? 0.13 : 0.2), r * 0.06],
        [(i - 2) * r * 0.17, r * (0.55 + 0.035 * (i - 2) ** 2), r * (1.02 - 0.03 * (i - 2) ** 2)],
      );
  }
  w.take(p, new Matrix4().makeRotationY(turn).setPosition(x, y, z));
}

function tub(w: Joinery, r: number, tall: number): void {
  turned(
    w,
    PAINTS.oak,
    [
      [r * 0.82, 0],
      [r, tall],
      [r * 0.9, tall],
      [r * 0.86, tall - 0.04],
      [0, tall - 0.04],
    ],
    [0, 0, 0],
    12,
  );
  for (const y of [0.2, 0.78]) {
    const at = r * (0.82 + 0.18 * y);
    turned(
      w,
      PAINTS.iron,
      [
        [at, tall * y - 0.02],
        [at + 0.014, tall * y - 0.02],
        [at + 0.018, tall * y + 0.02],
        [at + 0.004, tall * y + 0.02],
      ],
      [0, 0, 0],
      12,
    );
  }
}

/** The season's corner, beyond the far edge, between the watchers and the right candelabrum; its flames' places. */
function corner(w: Joinery, season: Season): { flames: Vector3[]; glow: Vector3 | null } {
  const flames: Vector3[] = [];
  tub(w, 0.2, 0.22);
  if (season === "winter") {
    post(w, PAINTS.darkOak, 0.03, 0.04, 0.3, [0, 0.3, 0], undefined, 7);
    const tiers = 6;
    for (let t = 0; t < tiers; t++) {
      const u = t / (tiers - 1);
      const r = 0.42 * (1 - u * 0.8);
      const y = 0.38 + u * 0.72;
      const twigs = Math.round(17 - 9 * u);
      for (let i = 0; i < twigs; i++) {
        const a = (i / twigs) * Math.PI * 2 + t * 0.7;
        w.add(
          one(FIR, i, t, 65),
          new ConeGeometry(0.05 + 0.02 * (1 - u), r * 1.1, 5),
          [Math.cos(a) * r * 0.5, y, Math.sin(a) * r * 0.5],
          [0, -a, -1.92],
        );
      }
      for (let i = 0; i < 5; i++) {
        const a = i * 1.257 + t * 0.9;
        const at = new Vector3(Math.cos(a) * r * 1.02, y - 0.06, Math.sin(a) * r * 1.02);
        if (t < tiers - 1 && i % 2 === t % 2) {
          post(w, PAINTS.wax, 0.012, 0.012, 0.07, [at.x, at.y + 0.05, at.z], undefined, 5);
          flames.push(at.clone().setY(at.y + 0.09));
        } else
          ball(w, i % 3 ? paint("#a81a1a", 0.15, 0.6) : PAINTS.gold, 0.034, [at.x, at.y - 0.03, at.z], undefined, undefined, 7);
      }
    }
    // The star.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      w.add(lit("#ffd98a", 3), new ConeGeometry(0.028, 0.1, 4), [Math.sin(a) * 0.045, 1.27 + Math.cos(a) * 0.045, 0], [0, 0, -a]);
    }
    return { flames, glow: new Vector3(0, 0.85, 0.42) };
  }
  if (season === "autumn") {
    // A sheaf of wheat, pumpkins at its foot.
    for (let i = 0; i < 60; i++) {
      const a = hash(i, 1, 66) * 6.28;
      const d = Math.sqrt(hash(i, 2, 66));
      const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
      const tall = 0.8 + 0.25 * hash(i, 3, 66);
      const top = new Vector3(x * 0.34, 0.2 + tall, z * 0.34);
      w.add(
        paint("#b8923c", 0.8),
        tube([new Vector3(x * 0.1, 0.2, z * 0.1), new Vector3(x * 0.09, 0.62, z * 0.09), top], 0.008, 4),
      );
      w.add(paint("#d0a848", 0.75), new ConeGeometry(0.022, 0.13, 5), [top.x, top.y + 0.04, top.z], [z * 0.5, 0, -x * 0.5]);
    }
    turned(
      w,
      cloth("#7a2a1c"),
      [
        [0.1, 0.55],
        [0.12, 0.6],
        [0.1, 0.65],
      ],
      [0, 0, 0],
      10,
    );
    pumpkin(w, 0.34, 0, 0.14, 0.19, 0.2, true);
    pumpkin(w, -0.32, 0, 0.16, 0.15, -0.3, false);
    return { flames, glow: new Vector3(0.36, 0.3, 0.5) };
  }
  const wood = paint("#4a3020", 0.75, 0, 0, 1);
  const crown = (count: number, r: number, y: number, put: (at: Vector3, i: number) => void) => {
    for (let i = 0; i < count; i++) {
      const k = 1 - (2 * (i + 0.5)) / count;
      const a = i * 2.39996;
      const s = Math.sqrt(1 - k * k);
      const d = r * (0.58 + 0.5 * hash(i, 4, 66));
      put(new Vector3(Math.cos(a) * s * d, y + k * d * 0.82, Math.sin(a) * s * d), i);
    }
  };
  if (season === "spring") {
    // A young cherry in bloom.
    w.add(
      wood,
      tube([new Vector3(0, 0.18, 0), new Vector3(0.03, 0.5, 0.01), new Vector3(-0.02, 0.8, 0)], (u) => 0.036 - 0.014 * u, 7),
    );
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      w.add(
        wood,
        tube([new Vector3(0, 0.55 + 0.04 * i, 0), new Vector3(Math.cos(a) * 0.2, 0.82 + 0.02 * i, Math.sin(a) * 0.2)], 0.012, 5),
      );
    }
    crown(300, 0.44, 0.92, (at, i) =>
      ball(
        w,
        i % 9 ? (PETALS[i % 3 ? 0 : 1] as Paint) : (GREEN[1] as Paint),
        0.026 + 0.022 * hash(i, 5, 66),
        [at.x, at.y, at.z],
        [1, 0.75, 1],
        undefined,
        5,
      ),
    );
    return { flames, glow: null };
  }
  // Summer: sunflowers.
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + 0.3;
    const tall = 0.75 + 0.35 * hash(i, 6, 66);
    const top = new Vector3(Math.cos(a) * 0.2, 0.2 + tall, Math.sin(a) * 0.16);
    w.add(
      GREEN[0] as Paint,
      tube(
        [
          new Vector3(Math.cos(a) * 0.05, 0.18, Math.sin(a) * 0.05),
          new Vector3(Math.cos(a) * 0.09, 0.2 + tall * 0.6, Math.sin(a) * 0.08),
          top,
        ],
        0.014,
        5,
      ),
    );
    for (const k of [0.35, 0.6])
      blade(
        w,
        one(GREEN, i, 7, 66),
        new Vector3(Math.cos(a) * 0.08, 0.2 + tall * k, Math.sin(a) * 0.08),
        [0.2, a + k * 9, 0],
        0.2,
      );
    const head = new Joinery();
    for (let p = 0; p < 15; p++) blade(head, paint("#e8a81c", 0.7), new Vector3(0, 0, 0), [0, (p / 15) * 6.2832, 0], 0.145);
    ball(head, paint("#3a2010", 0.85), 0.066, [0, 0.012, 0], [1, 0.35, 1], undefined, 9);
    w.take(
      head,
      new Matrix4()
        .makeRotationX(0.75)
        .premultiply(new Matrix4().makeRotationY(0.5 * Math.cos(a)))
        .setPosition(top.x, top.y, top.z),
    );
  }
  return { flames, glow: null };
}

/** At the bard's side, on the near right: small things only. */
function gifts(w: Joinery, season: Season): void {
  if (season === "winter") {
    for (const [x, z, a, h, dye, ribbon, t] of [
      [0, 0, 0.3, 0.2, "#7a1a1c", "#d8b050", 0.3],
      [0.3, 0.12, 0.2, 0.26, "#23456a", "#e8dcc0", -0.2],
      [0.02, 0.32, 0.22, 0.13, "#2c5a36", "#c8322a", 0.6],
    ] as const) {
      const g = new Joinery();
      block(g, cloth(dye), [a, h, a], [0, h / 2, 0]);
      for (const k of [0, 1])
        g.box(paint(ribbon, 0.45), [k ? a + 0.008 : 0.034, h + 0.008, k ? 0.034 : a + 0.008], [0, h / 2, 0]);
      for (const s of [-1, 1])
        ball(g, paint(ribbon, 0.45), 0.034, [s * 0.038, h + 0.024, 0], [1.3, 0.7, 0.6], [0, 0.6, s * 0.4], 6);
      w.take(g, new Matrix4().makeRotationY(t).setPosition(x, 0, z));
    }
  } else if (season === "autumn") {
    pumpkin(w, 0, 0, 0, 0.2, -0.5, true);
    pumpkin(w, 0.36, 0, 0.1, 0.14, 0.4, false);
    pumpkin(w, 0.1, 0, 0.36, 0.11, 0, false);
  } else {
    // A basket: flowers in spring, peaches in summer.
    turned(
      w,
      PAINTS.pine,
      [
        [0.17, 0],
        [0.23, 0.15],
        [0.25, 0.16],
        [0.21, 0.14],
        [0, 0.12],
      ],
      [0, 0, 0],
      12,
    );
    for (let i = 0; i < 16; i++) {
      const a = i * 2.39996;
      const d = 0.19 * Math.sqrt((i + 0.5) / 16);
      const at = new Vector3(Math.cos(a) * d, 0.19 + 0.05 * (1 - d / 0.2), Math.sin(a) * d);
      if (season === "spring") flower(w, at, 0.06, i);
      else ball(w, paint(i % 3 ? "#e08a4a" : "#c8503a", 0.65), 0.055, [at.x, at.y, at.z], undefined, undefined, 7);
    }
  }
}

/** Where the season's own things stand, on the plan. */
export function seasonSpots(plan: TavernPlan): { corner: { x: number; z: number }; gifts: { x: number; z: number } } {
  const { table: t, rim } = plan;
  return { corner: { x: t.x1 - 1.45, z: t.z0 - 0.75 }, gifts: { x: t.x1 + 0.5, z: rim.z0 + 11.25 } };
}

/** Everything of the season that stands on the floor. */
export function dressFor(season: Season, plan: TavernPlan, works: { far: Joinery; near: Joinery }, candles: Candles): void {
  const spots = seasonSpots(plan);
  const piece = new Joinery();
  const { flames, glow } = corner(piece, season);
  const at = stand(works.far, piece, { ...spots.corner, turn: 0 });
  for (const f of flames) candles.light(at(f.x, f.y, f.z), 0.075);
  if (glow)
    candles.lamp(at(glow.x, glow.y, glow.z), {
      color: season === "autumn" ? "#ff9a2e" : "#ffb866",
      power: 0.8,
      reach: 2.6,
      glow: 0.45,
    });
  const near = new Joinery();
  gifts(near, season);
  stand(works.near, near, { ...spots.gifts, turn: 0.2 });
}
