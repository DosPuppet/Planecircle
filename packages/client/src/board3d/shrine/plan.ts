/**
 * The shrine's plan (PLAN-X, redrawn in PLAN-Z): where things lie around the table. Pure (the terrain, the water, the
 * buildings and the life all read it; its tests check that nothing stands on the table).
 *
 * It is drawn in units of its own, `unit` world units each: the table is laid in screen pixels, so the scenery is scaled
 * to it and keeps the same proportions on a phone as on a large screen.
 *
 * The hinoki stage covers the rim and a walkway around it, over a bay. The camera looks down at the table and sees the
 * bay on three sides: a strip beyond the far side, two wedges beside the stage, wide at the far corners. The great torii
 * stands in the water of the far left corner, the fire basket before it; the pagoda on its island in the far right one,
 * a bridge to it from the stage; a headland with its pine on the left; islets on the far bay.
 */
import type { Bounds } from "../arena";
import type { Places } from "../diorama";

/** Land rising out of the bay: an ellipse, its top's height, the width of its shore. */
export interface Mound {
  x: number;
  z: number;
  rx: number;
  rz: number;
  top: number;
  shore: number;
}

export interface Spot {
  x: number;
  z: number;
}

export interface ShrinePlan {
  /** World units per unit of the diorama. */
  unit: number;
  /** The table, in the diorama's units: its rim, its battlefields, its columns of piles. */
  rim: Bounds;
  mats: Bounds[];
  piles: Bounds[];
  /** The stage's deck: the rim and its walkway. */
  stage: Bounds;
  /** Top of the deck, a mat's thickness under the table's plane. */
  deck: number;
  /** The water's level at rest (the tide moves it a few hundredths). */
  level: number;
  /** Ground height (seabed under the water, land) at a point. */
  height(x: number, z: number): number;
  /** The headland on the left, the pagoda's island, the spit beside it (its tree by the bridge), the islets of the far bay. */
  mounds: { headland: Mound; island: Mound; spit: Mound; islets: Mound[] };
  /** The great torii in the water off the far left corner, how it is turned, its size against `TORII`. */
  torii: Spot & { turn: number; size: number };
  /** The fire basket, before the torii. */
  fire: Spot;
  /** The five-story pagoda on its island, off the right side, how it is turned, its size. */
  pagoda: Spot & { turn: number; size: number };
  /** The bridge from the stage's right side to the island: its line, where it lands. */
  bridge: { z: number; x: number };
}

/** The walkway around the battlefields. */
export const WALK = 0.75;

/** The table the scenery is drawn for: its rim's width and depth. */
const WIDTH = 17.2;
const DEPTH = 13;

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Value noise, deterministic (no Math.random: the same shores every time). The neon city reads it too. */
function lattice(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export function noise(x: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const fx = x - i;
  const fz = z - j;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = lattice(i, j);
  const b = lattice(i + 1, j);
  const c = lattice(i, j + 1);
  const d = lattice(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** World units per unit of the diorama around a rim: the smaller of its width's and its depth's shares. */
export function unitFor(rim: Bounds): number {
  return Math.max(0.05, Math.min((rim.x1 - rim.x0) / WIDTH, (rim.z1 - rim.z0) / DEPTH));
}

export function shrinePlan(places: Places): ShrinePlan {
  const unit = unitFor(places.rim);
  const scaled = (b: Bounds): Bounds => ({ x0: b.x0 / unit, x1: b.x1 / unit, z0: b.z0 / unit, z1: b.z1 / unit });
  const rim = scaled(places.rim);
  const stage = { x0: rim.x0 - WALK, x1: rim.x1 + WALK, z0: rim.z0 - WALK, z1: rim.z1 + WALK };
  const level = -0.62;
  const seabed = -1.7;

  const headland: Mound = { x: stage.x0 - 4.3, z: stage.z0 + 6.1, rx: 2.5, rz: 2.7, top: -0.12, shore: 1.1 };
  // Wide enough towards the stage for the pagoda's steps, however ragged its shore there.
  const island: Mound = { x: stage.x1 + 2.9, z: stage.z0 + 3.9, rx: 2.15, rz: 3.05, top: -0.2, shore: 0.8 };
  const spit: Mound = { x: stage.x1 + 1.62, z: stage.z0 + 7.55, rx: 0.85, rz: 0.72, top: -0.24, shore: 0.5 };
  const islets: Mound[] = [
    { x: stage.x1 - 1.6, z: stage.z0 - 2.35, rx: 0.75, rz: 0.5, top: -0.42, shore: 0.45 },
    { x: stage.x0 + 4.4, z: stage.z0 - 2.55, rx: 0.5, rz: 0.36, top: -0.45, shore: 0.4 },
  ];
  /** A mound's height at a point: its shore uneven, its top rolling. */
  const mound = (m: Mound, x: number, z: number) => {
    const ragged = 0.34 * (noise(x * 1.1 + m.x, z * 1.1) - 0.5) + 0.16 * (noise(x * 3.1, z * 3.1 + m.z) - 0.5);
    const d = Math.hypot((x - m.x) / m.rx, (z - m.z) / m.rz) - 1;
    const out = d * Math.min(m.rx, m.rz) + ragged;
    const land = 1 - smooth(-m.shore * 0.35, m.shore, out);
    const roll = 0.1 * (noise(x * 0.9, z * 0.9 + 5) - 0.4) * smooth(0, 0.8, -out);
    return seabed + (m.top + roll - seabed) * land;
  };
  const all = [headland, island, spit, ...islets];
  const height = (x: number, z: number) => {
    let y = seabed + 0.1 * (noise(x * 0.9, z * 0.9) - 0.5) - 0.3 * smooth(0, 8, stage.z0 - z);
    for (const m of all) if (Math.abs(x - m.x) < m.rx + 2.5 && Math.abs(z - m.z) < m.rz + 2.5) y = Math.max(y, mound(m, x, z));
    return y;
  };
  return {
    unit,
    rim,
    mats: places.mats.map(scaled),
    piles: places.piles.map(scaled),
    stage,
    deck: -0.06,
    level,
    height,
    mounds: { headland, island, spit, islets },
    torii: { x: stage.x0 - 1.97, z: stage.z0 + 1.02, turn: 0.2, size: 0.93 },
    fire: { x: stage.x0 - 1.35, z: stage.z0 + 2.75 },
    pagoda: { x: stage.x1 + 1.72, z: stage.z0 + 3.5, turn: -0.34, size: 0.9 },
    bridge: { z: stage.z0 + 6.05, x: stage.x1 + 1.75 },
  };
}
