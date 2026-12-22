/**
 * The dioramas' own units (PLAN-Z): the table is laid in screen pixels, so a diorama is drawn in units of its own, scaled
 * to it, and keeps the same proportions on a phone as on a large screen. Pure.
 */
import type { Bounds } from "../arena";
import type { Places } from "../diorama";

/** The table the scenery is drawn for: its rim's width and depth. */
const WIDTH = 17.2;
const DEPTH = 13;

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** World units per unit of the diorama around a rim: the smaller of its width's and its depth's shares. */
export function unitFor(rim: Bounds): number {
  return Math.max(0.05, Math.min((rim.x1 - rim.x0) / WIDTH, (rim.z1 - rim.z0) / DEPTH));
}

/** The table in the diorama's units: its rim, its battlefields, its columns of piles. */
export function inUnits(places: Places, unit: number): Places {
  const scaled = (b: Bounds): Bounds => ({ x0: b.x0 / unit, x1: b.x1 / unit, z0: b.z0 / unit, z1: b.z1 / unit });
  return { rim: scaled(places.rim), mats: places.mats.map(scaled), piles: places.piles.map(scaled) };
}
