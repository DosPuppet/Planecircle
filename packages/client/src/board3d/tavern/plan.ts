/**
 * The tavern's plan (PLAN-AB): where things stand around the table. Pure (its tests check that nothing stands on the
 * battlefields nor above them), in units of its own, `unit` world units each: the table is laid in screen pixels, so the
 * hall is scaled to it and keeps its proportions on a phone as on a large screen.
 *
 * The hall of a great tavern at night, seen from above like a doll's house: its oak table, as large as a stage, bears the
 * battlefields; around it, a step lower, the flagstones. The camera shows two wedges beside the table, wide at the far
 * corners, and a strip beyond its far edge. The great hearth fills the far left corner, turned towards the table and us,
 * the bar the far right one; the regulars lean on the far edge. On the near side nothing rises.
 */
import type { Bounds } from "../arena";
import { inUnits, unitFor } from "../common/units";
import type { Places } from "../diorama";

export interface Spot {
  x: number;
  z: number;
  /** Which way it looks: the angle from the near side (+z) towards the right (+x), in radians. */
  turn: number;
}

export interface TavernPlan {
  /** World units per unit of the plan. */
  unit: number;
  rim: Bounds;
  mats: Bounds[];
  piles: Bounds[];
  /** The table's top: the rim and a margin. */
  table: Bounds;
  /** The middle of the hearth's mouth, on the floor. */
  hearth: Spot;
  /** The middle of the bar's counter, on the floor. */
  bar: Spot;
  /** Where the dragon sleeps, before the fire; the armchair beside it. */
  dragon: Spot;
  armchair: Spot;
  /** The round table of the adventurers, on the right; the bard below it. */
  round: Spot;
  bard: Spot;
}

/** Heights: the table's top (a mat's thickness under the cards), the floor. */
export const TOP = -0.06;
export const FLOOR = -0.86;
/** How much larger than their own units the hall's folk and furniture are (a man: 1.15 units of his own). */
export const GROWN = 1.24;
/** The dragon's rug: its half width and depth, before it grows with the furniture. */
export const RUG = { x: 1.12, z: 0.94 } as const;
/** The table's margin around the rim: at its sides, beyond, on the near side. */
export const MARGIN = { side: 0.62, far: 0.95, near: 0.62 } as const;

export function tavernPlan(places: Places): TavernPlan {
  const unit = unitFor(places.rim);
  const { rim, mats, piles } = inUnits(places, unit);
  const left = (dx: number, dz: number, turn: number): Spot => ({ x: rim.x0 - dx, z: rim.z0 + dz, turn });
  const right = (dx: number, dz: number, turn: number): Spot => ({ x: rim.x1 + dx, z: rim.z0 + dz, turn });
  return {
    unit,
    rim,
    mats,
    piles,
    table: {
      x0: rim.x0 - MARGIN.side,
      x1: rim.x1 + MARGIN.side,
      z0: rim.z0 - MARGIN.far,
      z1: rim.z1 + MARGIN.near,
    },
    hearth: left(3.05, 2.7, 0.87),
    bar: right(2.72, 1.42, -0.6),
    dragon: left(2.3, 5.45, 0.4),
    armchair: left(1.75, 7.95, 1.3),
    round: right(2.28, 6.05, 0),
    bard: right(1.65, 9.75, -0.7),
  };
}

/** A place given in a spot's own axes (`across` to its left as it looks at us, `out` before it), on the plan. */
export function from(s: Spot, across: number, out: number): { x: number; z: number } {
  const c = Math.cos(s.turn);
  const n = Math.sin(s.turn);
  return { x: s.x + across * c + out * n, z: s.z - across * n + out * c };
}
