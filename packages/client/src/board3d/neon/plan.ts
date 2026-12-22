/**
 * The neon city's plan (PLAN-Y, rebuilt in PLAN-AA): the rooftop the battlefields lie on and the megacity around it, in
 * units of its own (`units.ts`; one is about five meters). Pure: the tests check that nothing stands over the table and
 * nothing rises on its near side.
 *
 * It is laid out for the camera, which looks down at the table and never moves. Beyond the far edge, across an avenue,
 * stand the great towers: it sees only a few of their floors, but the wet deck mirrors the rest of them, up to the clouds.
 * The two at the corners face it whole: the dragon's on the left, the one of the great screens on the right. On the left
 * the avenue opens wide (the maglev and the flying cars cross it) and ends on a wall of signs; on the right, a rooftop bar
 * lies below ours. Under it all, an expressway, and the smog lit from the streets.
 */
import type { Bounds } from "../arena";
import { hash } from "../common/noise";
import { inUnits, unitFor } from "../common/units";
import type { Places } from "../diorama";

/** How a building is made: dark plates and lines of light; offices of glass; flats with balconies; a warren; works. */
export const STYLES = ["mega", "glass", "flats", "hive", "works"] as const;
export type Style = (typeof STYLES)[number];

export interface Building extends Bounds {
  /** The height of its roof (the battlefields are at 0). */
  top: number;
  style: Style;
  /** What it is drawn from: its windows, its roof, its colors. */
  seed: number;
}

/** A screen on a wall: its middle, its size, where it faces (0: the viewer; a quarter turn: the right). */
export interface Screen {
  at: [number, number, number];
  w: number;
  h: number;
  turn: number;
  seed: number;
}

export interface NeonPlan {
  /** World units per unit of the plan. */
  unit: number;
  rim: Bounds;
  mats: Bounds[];
  piles: Bounds[];
  /** The deck: the rim and a walkway. */
  stage: Bounds;
  /** Our roof, a little wider. */
  roof: Bounds;
  /** The deck's level (the battlefields' panels stand a little over it). */
  deck: number;
  /** The streets' level. */
  street: number;
  buildings: Building[];
  /** The dragon's tower, the screens' tower, the wall of signs, the rooftop bar (all in `buildings`). */
  dragon: Building;
  screens: Building;
  signs: Building;
  bar: Building;
  /** The great screens. */
  displays: Screen[];
  /** The maglev's rail, along the roof's left side: its middle, its level, its ends. */
  rail: { x: number; y: number; from: number; to: number };
  /** The expressway under the far edge: points of its middle. */
  expressway: [number, number, number][];
}

/** The walkway around the battlefields. */
export const WALK = 0.6;
/** The roof beyond the walkway: the technical ledge on the far side, a rail on the sides, a sliver on the near side. */
export const LEDGE = { far: 0.9, side: 0.35, near: 0.3 };
/** The levels of the deck and of the streets. */
export const DECK = -0.055;
export const STREET = -24;
/** The avenue beyond the far edge, and the canyon on the left. */
export const AVENUE = 5;
const CANYON = 6.8;

export function neonPlan(places: Places): NeonPlan {
  const unit = unitFor(places.rim);
  const { rim, mats, piles } = inUnits(places, unit);
  const stage = { x0: rim.x0 - WALK, x1: rim.x1 + WALK, z0: rim.z0 - WALK, z1: rim.z1 + WALK };
  const roof = { x0: stage.x0 - LEDGE.side, x1: stage.x1 + LEDGE.side, z0: stage.z0 - LEDGE.far, z1: stage.z1 + LEDGE.near };
  const mid = (roof.z0 + roof.z1) / 2;
  const far = roof.z0 - AVENUE;
  // On the left of our roof, on its right: from it to `a0` and `a1` units away.
  const left = (a0: number, a1: number, z0: number, z1: number, top: number, style: Style, seed: number): Building => ({
    x0: roof.x0 - a1,
    x1: roof.x0 - a0,
    z0,
    z1,
    top,
    style,
    seed,
  });
  const right = (a0: number, a1: number, z0: number, z1: number, top: number, style: Style, seed: number): Building => ({
    x0: roof.x1 + a0,
    x1: roof.x1 + a1,
    z0,
    z1,
    top,
    style,
    seed,
  });
  const dragon = left(1.7, 8.7, far - 8, far, 18, "mega", 6);
  const screens = right(1.7, 9.1, far - 8, far, 14, "glass", 8);
  const signs = left(CANYON, CANYON + 6.6, far + 1.7, mid - 3.2, -4.4, "hive", 17);
  const bar = right(3.3, 10.2, far + 1.6, mid - 2.6, -6, "flats", 26);
  const buildings: Building[] = [
    dragon,
    screens,
    signs,
    bar,
    left(CANYON - 0.4, CANYON + 6, mid - 1.8, mid + 5.2, -7.2, "flats", 35),
    left(CANYON - 0.2, CANYON + 6, mid + 6.4, mid + 14, -9, "works", 44),
    right(3.5, 9.8, mid - 1.4, mid + 5.6, -9.2, "works", 53),
    right(3.5, 9.8, mid + 6.8, mid + 14, -11, "hive", 62),
    // Further out on the sides.
    left(10.4, 17.4, far - 8, far, 7, "flats", 71),
    right(10.8, 18, far - 8, far, 5, "hive", 80),
  ];
  // Beyond the far edge, a row of towers between the two of the corners.
  const from = roof.x0 + 0.1;
  const to = roof.x1 - 0.1;
  const count = Math.max(3, Math.round((to - from) / 6.3));
  const cell = (to - from) / count;
  for (let i = 0; i < count; i++) {
    const x0 = from + i * cell + 0.55;
    buildings.push({
      x0,
      x1: x0 + cell - 1.1,
      z0: far - 6.5 - 1.5 * hash(i, 3),
      z1: far - 0.5 * hash(i, 5),
      top: 9 + 13 * hash(i, 7, 2),
      style: (["glass", "mega", "flats"] as const)[i % 3] as Style,
      seed: 100 + i * 9,
    });
  }
  // The city further out: a grid of blocks, higher the further beyond (the deck mirrors their tops), lower on the sides.
  const cx = (roof.x0 + roof.x1) / 2;
  const reach = (roof.x1 - roof.x0) / 2 + 40;
  for (let row = 0; row < 4; row++) {
    const z1 = far - 12 - row * 11;
    for (let x = cx - reach, i = 0; x < cx + reach - 4; i++) {
      const w = 5 + 3.5 * hash(i, row, 1);
      buildings.push({
        x0: x,
        x1: Math.min(x + w, cx + reach),
        z0: z1 - 6 - 2 * hash(i, row, 2),
        z1: z1 - 1.5 * hash(i, row, 4),
        top: 12 + row * 13 + 22 * hash(i, row, 3),
        style: STYLES[Math.floor(hash(i, row, 5) * 4)] as Style,
        seed: 200 + row * 40 + i,
      });
      x += w + 1.4 + 1.8 * hash(i, row, 6);
    }
  }
  for (const side of [left, right])
    for (let col = 0; col < 3; col++)
      for (let z = far + 1.5, j = 0; z < mid + 13; j++) {
        const d = 5 + 2.5 * hash(col, j, side === left ? 7 : 8);
        const k = side === left ? 0 : 1;
        const a = 15.4 + col * 9.5;
        buildings.push(
          side(
            a,
            a + 7,
            z,
            z + d,
            -3 - 7 * hash(col, j, 9, k),
            STYLES[1 + Math.floor(hash(col, j, 10, k) * 4)] as Style,
            400 + col * 20 + j + k * 200,
          ),
        );
        z += d + 1.6;
      }

  const front = (b: Building, x: number, y: number, w: number, h: number, seed: number): Screen => ({
    at: [x, y, b.z1 + 0.14],
    w,
    h,
    turn: 0,
    seed,
  });
  const displays: Screen[] = [
    // The great screen over the avenue on the right (as far out as our roof hides its foot from the viewer), and one above
    // it that only the deck shows.
    front(screens, Math.min(roof.x1 * 1.31, roof.x1 + 4.2) + 2.25, -4.3, 4.5, 3.9, 1),
    front(screens, screens.x0 + 3.7, 5.2, 5.6, 8.4, 4),
    // On the wall of signs, facing our roof.
    { at: [signs.x1 + 0.14, -6.9, (signs.z0 + signs.z1) / 2 + 1.3], w: 3.1, h: 2, turn: Math.PI / 2, seed: 2 },
  ];
  buildings.slice(10, 10 + count).forEach((b, i) => {
    const w = Math.min(4.6, b.x1 - b.x0 - 0.8);
    displays.push(front(b, (b.x0 + b.x1) / 2, 5.4 + (i % 2) * 2.6, w, w * (i % 2 ? 0.62 : 1.5), 5 + i));
  });
  return {
    unit,
    rim,
    mats,
    piles,
    stage,
    roof,
    deck: DECK,
    street: STREET,
    buildings,
    dragon,
    screens,
    signs,
    bar,
    displays,
    rail: { x: roof.x0 - 0.78, y: -0.04, from: roof.z1 + 12, to: far - 40 },
    expressway: [
      [cx - reach, -9.5, far - 2],
      [roof.x0 - 14, -7.6, far + 1.1],
      [roof.x0 - 5, -6.9, far + 2.3],
      [cx, -6.8, far + 2.6],
      [roof.x1 + 5, -7.6, far + 2.1],
      [roof.x1 + 14, -8.8, far + 0.6],
      [cx + reach, -10.5, far - 3],
    ],
  };
}
