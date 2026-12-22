/**
 * Where the city's signs hang (PLAN-AA): blades standing out from the walls along the canyons, tubes and backlit boards by
 * turns (`tubes.ts`, `screens.ts`), and words on the towers over the avenue. (The two on our own ledge are the rooftop's.)
 * Each sheds its light in the city's (`glow.ts`): on the wall it hangs on, on the roofs, in the smog around it.
 */
import { Vector3 } from "three";
import type { Joinery, Triple } from "../common/kit";
import { hash } from "../common/noise";
import { BOARDS } from "./ads";
import { type Air, NEON } from "./air";
import type { Building, NeonPlan } from "./plan";
import type { Board } from "./screens";
import { extent, type Sign, type Tubes } from "./tubes";
import { PAINTS } from "./works";

/** The words of the tubes along the canyons. */
const WORDS = [
  "ラーメン",
  "ホテル",
  "カラオケ",
  "ネオン",
  "カクテル",
  "スシ",
  "タクシー",
  "サイバー",
  "ドラゴン",
  "マンガ",
  "バー",
  "ゲーム",
] as const;

export function hangSigns(o: { plan: NeonPlan; air: Air; works: Joinery; tubes: Tubes }): Board[] {
  const { plan, air, works, tubes } = o;
  const boards: Board[] = [];

  /** A sign's light around it: along its height or its width. */
  const shed = (at: Triple, w: number, h: number, color: string, power: number) => {
    const n = Math.max(1, Math.round(Math.max(w, h) / 1.6));
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n - 0.5;
      air.glow.add(
        at[0] + (w > h ? k * w : 0),
        at[1] + (w > h ? 0 : k * h),
        at[2] + 0.4,
        color,
        power / Math.sqrt(n),
        4.5 + 1.3 * Math.sqrt(w * h),
      );
    }
  };

  /** A frame of tube around a board. */
  const rim = ([x, y, z]: Triple, w: number, h: number, color: string, phase: number) => {
    const [a, b] = [w / 2, h / 2];
    const p = [
      [-a, b],
      [a, b],
      [a, -b],
      [-a, -b],
      [-a, b],
    ].map(([u, v]) => new Vector3(x + (u as number), y + (v as number), z));
    tubes.line(p, 0.017, color, phase, 0);
  };

  /** A blade: a board standing out from a wall at `x`, towards `side`, facing the viewer. */
  const blade = (x: number, side: 1 | -1, y: number, z: number, k: number, big = 1) => {
    const gap = 0.16;
    const tubed = k % 5 < 2;
    if (tubed) {
      const text = WORDS[Math.floor(hash(k, 3) * WORDS.length)] as string;
      const color = NEON[Math.floor(hash(k, 4) * NEON.length)] as string;
      const size = (0.62 + 0.24 * hash(k, 5)) * big;
      const { w, h } = extent({ text, size, upright: true });
      const [bw, bh] = [w + 0.26, h + 0.3];
      const at: Triple = [x + side * (gap + bw / 2), y, z];
      works.box(PAINTS.black, [bw, bh, 0.1], at);
      for (const s of [-0.32, 0.32]) works.box(PAINTS.steel, [gap + 0.1, 0.05, 0.05], [x + (side * gap) / 2, y + s * bh, z]);
      tubes.sign({
        text,
        at: new Vector3(at[0], at[1], at[2] + 0.11),
        turn: 0,
        size,
        color,
        upright: true,
        mood: ([0, 1, 0, 2] as const)[k % 4],
      });
      rim([at[0], at[1], at[2] + 0.07], bw - 0.08, bh - 0.08, NEON[(k * 5 + 2) % NEON.length] as string, k * 0.13);
      shed(at, bw, bh, color, 1.5 * bw * bh);
    } else {
      const b = Math.floor(hash(k, 7) * BOARDS.length);
      const w = (0.6 + 0.34 * hash(k, 8)) * big;
      const h = w * (2.3 + 0.9 * hash(k, 9));
      const at: Triple = [x + side * (gap + w / 2), y, z];
      works.box(PAINTS.dark, [w + 0.06, h + 0.06, 0.14], at);
      for (const s of [-0.32, 0.32]) works.box(PAINTS.steel, [gap + 0.1, 0.05, 0.05], [x + (side * gap) / 2, y + s * h, z]);
      boards.push({ at: [at[0], at[1], at[2] + 0.075], w, h, turn: 0, k: b });
      shed(at, w, h, (BOARDS[b] as (typeof BOARDS)[number])[1], 1.05 * w * h);
    }
  };

  /** Blades down a wall that faces the canyon: `rows` heights by turns, from the near end. */
  const wall = (b: Building, side: 1 | -1, from: number, step: number, rows: number[], seed: number, big = 1) => {
    const x = side > 0 ? b.x1 : b.x0;
    for (let i = 0, z = b.z1 - from; z > b.z0 + 0.3; i++, z -= step)
      blade(x, side, b.top - (rows[i % rows.length] as number) - 0.7 * hash(i, seed), z, seed + i, big);
  };
  wall(plan.signs, 1, 0.3, 0.74, [2, 4.7, 3.2, 6.4], 11, 1.12);
  wall(plan.bar, -1, 0.5, 0.95, [2.4, 4.8, 3.5], 41);
  const [, , , , flats, , worksOnRight] = plan.buildings;
  if (flats) wall(flats, 1, 0.5, 1.25, [2, 4.4], 71);
  if (worksOnRight) wall(worksOnRight, -1, 0.7, 1.5, [2.2, 4], 95);

  // On the towers' faces, over the avenue.
  const tower = (s: Sign, power: number, back = true) => {
    const { w, h } = extent(s);
    tubes.sign(s);
    if (back) works.box(PAINTS.black, [w + 0.3, h + 0.34, 0.1], [s.at.x, s.at.y, s.at.z - 0.14]);
    shed([s.at.x, s.at.y, s.at.z + 0.5], w, h, s.color as string, power);
  };
  const { dragon, screens } = plan;
  const face = dragon.z1 + 0.24;
  tower(
    {
      text: "ドラゴン",
      at: new Vector3(dragon.x1 - 0.95, -5.1, face),
      turn: 0,
      size: 1.12,
      color: "#22e4ff",
      upright: true,
      thick: 0.05,
      mood: 1,
    },
    9,
  );
  tower({ text: "NEXA", at: new Vector3(dragon.x0 + 2.9, -3.1, face), turn: 0, size: 0.95, color: "#ff2bd6", thick: 0.05 }, 4.5);
  tower(
    {
      text: "HOTEL",
      at: new Vector3(screens.x1 - 1.05, -8.5, face),
      turn: 0,
      size: 0.8,
      color: "#ff3f5f",
      upright: true,
      thick: 0.05,
      mood: 2,
    },
    5,
  );
  tower({ text: "OMNI", at: new Vector3(screens.x0 + 3.4, -7.3, face), turn: 0, size: 0.72, color: "#8b5cff", thick: 0.05 }, 4);
  return boards;
}
