/**
 * The rooftop bar below ours, on the right (PLAN-AA): a wooden deck, a pool lit from under, a dance floor that changes to
 * the beat, umbrellas aglow, garlands of bulbs, a counter and its bottles, and its people, who dance.
 */
import { Color, ConeGeometry, CylinderGeometry, OctahedronGeometry, SphereGeometry, Vector3 } from "three";
import type { Joinery } from "../common/kit";
import { hash } from "../common/noise";
import type { Air } from "./air";
import { FACE, type Faces } from "./facades";
import type { NeonPlan } from "./plan";
import type { Tubes } from "./tubes";
import { alive, lit, PAINTS } from "./works";

const CLOTHES = ["#e8e8f0", "#ff4fb8", "#28c8ff", "#ffb020", "#7a4dff", "#20242e", "#c02848", "#3fe0a0"];

export interface Bar {
  /** The pool: its middle, on the water (the koi swim over it). */
  pool: Vector3;
}

export function openBar(o: {
  plan: NeonPlan;
  works: Joinery;
  air: Air;
  tubes: Tubes;
  faces: (add: (f: Faces) => void) => void;
}): Bar {
  const { plan, works, air, tubes } = o;
  const b = plan.bar;
  const y = b.top;
  const x = (u: number) => b.x0 + u;
  const z = (v: number) => b.z1 - v;
  const depth = b.z1 - b.z0;
  // Its parapet, a line of light on it; its floor of planks.
  works.box(PAINTS.concrete, [b.x1 - b.x0, 0.26, 0.12], [(b.x0 + b.x1) / 2, y + 0.13, b.z1 - 0.06]);
  works.box(PAINTS.concrete, [0.12, 0.26, depth], [b.x0 + 0.06, y + 0.13, (b.z0 + b.z1) / 2]);
  works.box(PAINTS.concrete, [b.x1 - b.x0, 0.26, 0.12], [(b.x0 + b.x1) / 2, y + 0.13, b.z0 + 0.06]);
  tubes.line(
    [
      new Vector3(b.x1, y + 0.29, b.z1 - 0.06),
      new Vector3(b.x0 + 0.06, y + 0.29, b.z1 - 0.06),
      new Vector3(b.x0 + 0.06, y + 0.29, b.z0 + 0.06),
    ],
    0.022,
    "#ff2bd6",
  );
  for (let i = 0; i < 24; i++)
    works.box(PAINTS.wood, [0.2, 0.05, depth - 0.4], [x(0.26 + i * 0.215), y + 0.025 + 0.004 * hash(i, 5), (b.z0 + b.z1) / 2]);

  // The pool and the dance floor.
  const pool = { u: 0.55, v: 0.55, w: 2, d: 2.7 };
  const dance = { u: 0.7, v: 4.1, w: 2.3, d: 2 };
  o.faces((f) => {
    f.face([x(pool.u), y + 0.07, z(pool.v + pool.d)], [pool.w, 0, 0], [0, 0, pool.d], [0, 1, 0], 1, 0, FACE.pool);
    f.face([x(dance.u), y + 0.08, z(dance.v + dance.d)], [dance.w, 0, 0], [0, 0, dance.d], [0, 1, 0], 2, 0, FACE.dance);
  });
  const middle = new Vector3(x(pool.u + pool.w / 2), y + 0.1, z(pool.v + pool.d / 2));
  air.glow.add(middle.x, y + 0.6, middle.z, "#10c8ff", 5, 5);
  air.glow.add(x(dance.u + dance.w / 2), y + 0.7, z(dance.v + 1), "#ff2bd6", 5, 5);

  // Umbrellas over their tables.
  const tables: [number, number][] = [
    [3.35, 0.95],
    [4.5, 1.75],
    [3.35, 2.7],
    [4.6, 3.5],
    [3.7, 6.7],
    [1.5, 7],
  ];
  tables.forEach(([u, v], i) => {
    const warm = i % 2 === 0;
    works.box(PAINTS.steel, [0.035, 0.72, 0.035], [x(u), y + 0.36, z(v)]);
    // (Eight panels, of its color and of white by turns, each catching the light its own way.)
    for (let k = 0; k < 8; k++) {
      const g = new ConeGeometry(0.58, 0.3, 1, 1, true, (k * Math.PI) / 4 + i, Math.PI / 4).toNonIndexed();
      g.computeVertexNormals();
      works.add({ ...PAINTS.white, color: new Color(k % 2 ? "#fff0e4" : warm ? "#ff2f6a" : "#ff8a1a"), glow: 0.16 }, g, [
        x(u),
        y + 0.78,
        z(v),
      ]);
    }
    works.add(PAINTS.white, new CylinderGeometry(0.17, 0.17, 0.025, 10), [x(u), y + 0.27, z(v)]);
    works.add(lit("#ffd090", 2.6), new SphereGeometry(0.03, 6, 5), [x(u) + 0.05, y + 0.32, z(v)]);
    air.glow.add(x(u), y + 0.5, z(v), warm ? "#ff4f7a" : "#ffa040", 2.2, 2.6);
  });

  // The counter along the far side, the bottles behind it.
  const [cu, cv] = [3.9, depth - 0.9];
  works.box(PAINTS.wood, [2.6, 0.4, 0.3], [x(cu), y + 0.2, z(cv - 0.35)]);
  works.box(PAINTS.white, [2.7, 0.03, 0.38], [x(cu), y + 0.42, z(cv - 0.35)]);
  works.box(lit("#22e4ff", 2.2), [2.6, 0.025, 0.02], [x(cu), y + 0.38, z(cv - 0.35) + 0.16]);
  works.box(PAINTS.dark, [2.7, 0.9, 0.16], [x(cu), y + 0.45, z(cv + 0.28)]);
  for (let i = 0; i < 26; i++)
    works.box(
      lit(["#ffb040", "#5dff9a", "#ff5a7a", "#7ad8ff", "#ffe08a"][i % 5] as string, 1.1),
      [0.045, 0.12 + 0.05 * hash(i, 8), 0.04],
      [x(cu - 1.2 + (i % 13) * 0.2), y + (i < 13 ? 0.44 : 0.68), z(cv + 0.28) + 0.1],
    );
  air.glow.add(x(cu), y + 0.6, z(cv - 0.2), "#ffc070", 4, 3.6);

  // Garlands from mast to mast.
  const masts: [number, number][] = [
    [0.2, 0.2],
    [5.4, 0.2],
    [0.2, 3.75],
    [5.4, 4.4],
    [0.2, 6.6],
    [5.4, 7.6],
  ];
  for (const [u, v] of masts) works.box(PAINTS.steel, [0.05, 1.25, 0.05], [x(u), y + 0.62, z(v)]);
  for (const [i, j] of [
    [0, 1],
    [0, 3],
    [2, 3],
    [2, 5],
    [4, 5],
    [1, 2],
  ] as const) {
    const [u0, v0] = masts[i] as [number, number];
    const [u1, v1] = masts[j] as [number, number];
    const n = Math.round(Math.hypot(u1 - u0, v1 - v0) / 0.3);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const at = new Vector3(x(u0 + (u1 - u0) * t), y + 1.22 - 1.5 * t * (1 - t), z(v0 + (v1 - v0) * t));
      tubes.add(
        new OctahedronGeometry(0.032).translate(at.x, at.y, at.z),
        k % 4 === 2 ? "#ff6fb0" : "#ffb860",
        hash(i, j, k),
        k % 7 === 3 ? 1 : 0,
      );
    }
  }

  // The people: by the pool, at the tables, at the counter; most of them on the floor.
  const person = (u: number, v: number, i: number, dances: boolean) => {
    const cloth = CLOTHES[Math.floor(hash(i, 1, 6) * CLOTHES.length)] as string;
    const legs = CLOTHES[Math.floor(hash(i, 2, 6) * 3) + 4] as string;
    const beat = dances ? hash(i, 3, 6) * 0.99 : -2;
    const paint = (c: string) => (dances ? alive(c, beat) : { ...alive(c, 0), cover: 0 });
    const s = 0.92 + 0.16 * hash(i, 4, 6);
    const at = (h: number): [number, number, number] => [x(u), y + 0.06 + h * s, z(v)];
    works.add(paint(legs), new CylinderGeometry(0.05, 0.04, 0.17, 6), at(0.085));
    works.add(paint(cloth), new CylinderGeometry(0.075, 0.055, 0.16, 7), at(0.24));
    works.add(paint(["#e0b090", "#8a5a3c", "#c98f6a"][i % 3] as string), new SphereGeometry(0.045, 7, 6), at(0.37));
    works.add(
      paint(["#1a1008", "#ff4fb8", "#3a2010", "#22e4ff"][i % 4] as string),
      new SphereGeometry(0.048, 7, 4, 0, Math.PI * 2, 0, 1.4),
      at(0.38),
    );
    if (dances)
      for (const a of [-1, 1])
        works.box(paint(cloth), [0.03, 0.16, 0.03], [x(u) + a * 0.09, y + 0.06 + 0.33 * s, z(v)], [0, 0, a * -0.5]);
  };
  for (let i = 0; i < 15; i++)
    person(dance.u + 0.25 + (dance.w - 0.5) * hash(i, 11), dance.v + 0.2 + (dance.d - 0.4) * hash(i, 12), i, true);
  tables.forEach(([u, v], i) => {
    for (let k = 0; k < 2 + (i % 2); k++) {
      const a = k * 2.3 + i;
      person(u + Math.cos(a) * 0.34, v + Math.sin(a) * 0.34, 20 + i * 4 + k, false);
    }
  });
  for (let i = 0; i < 5; i++) person(cu - 1.1 + i * 0.52, cv - 0.75, 50 + i, i % 2 === 0);
  for (let i = 0; i < 4; i++) person(pool.u + pool.w + 0.18, pool.v + 0.3 + i * 0.62, 60 + i, false);
  return { pool: middle };
}
