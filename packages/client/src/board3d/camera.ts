/**
 * The camera of the 3D board (PLAN-W W2): it looks down at the table at a fixed angle, as on MTG Arena (the far side
 * smaller), from as close as the whole table still fits in the screen, inside the bands the DOM HUD keeps. Pure.
 */
import { lookAt, type Mat4, multiply, perspective, transform, type Vec3 } from "./project";
import { seatTable, type Table, tableBounds } from "./seats";

export interface Framing {
  eye: Vec3;
  target: Vec3;
  /** Vertical field of view, degrees. */
  fov: number;
  near: number;
  far: number;
}

/** Angle of the view below the horizon (degrees): 90 would be straight down. */
export const PITCH = 52;
export const FOV = 34;

export function viewProjection(f: Framing, aspect: number): Mat4 {
  return multiply(perspective(f.fov, aspect, f.near, f.far), lookAt(f.eye, f.target));
}

/**
 * The closest camera that shows the table `bounds` (world units, on y = 0) inside the screen less `margin` (shares of
 * the screen height or width kept free at the top, bottom and on each side), the table centered in what is left.
 */
export function frameTable(o: {
  aspect: number;
  bounds: { x0: number; x1: number; z0: number; z1: number };
  margin: { top: number; bottom: number; side: number };
  fov?: number;
  pitch?: number;
}): Framing {
  const fov = o.fov ?? FOV;
  const pitch = ((o.pitch ?? PITCH) * Math.PI) / 180;
  const { x0, x1, z0, z1 } = o.bounds;
  const cx = (x0 + x1) / 2;
  // Allowed band, in normalized device coordinates (y up).
  const yLow = -1 + 2 * o.margin.bottom;
  const yHigh = 1 - 2 * o.margin.top;
  const xMax = 1 - 2 * o.margin.side;
  const framing = (tz: number, d: number): Framing => ({
    eye: [cx, d * Math.sin(pitch), tz + d * Math.cos(pitch)],
    target: [cx, 0, tz],
    fov,
    near: d / 20,
    far: d * 4,
  });
  // Where the camera at distance `d` of (cx, 0, tz) shows a point of the table: what `viewProjection` gives, worked out for
  // this angle (thousands of points are tried, at each step of a window being resized).
  const [sin, cos] = [Math.sin(pitch), Math.cos(pitch)];
  const zoom = 1 / Math.tan((fov * Math.PI) / 360);
  const ndcY = (d: number, tz: number, z: number) => (-zoom * (z - tz) * sin) / (d - (z - tz) * cos);
  const ndcX = (d: number, tz: number, x: number, z: number) => ((zoom / o.aspect) * (x - cx)) / (d - (z - tz) * cos);
  // For a distance, the target that centers the table's far and near edges in the band.
  const centered = (d: number): number => {
    const mid = (yLow + yHigh) / 2;
    let lo = z0 - (z1 - z0);
    let hi = z1 + (z1 - z0);
    for (let i = 0; i < 60; i++) {
      const tz = (lo + hi) / 2;
      const c = (ndcY(d, tz, z0) + ndcY(d, tz, z1)) / 2;
      // Moving the target towards the viewer moves the table up on the screen.
      if (c > mid) hi = tz;
      else lo = tz;
    }
    return (lo + hi) / 2;
  };
  const fits = (d: number) => {
    const tz = centered(d);
    return ndcY(d, tz, z0) <= yHigh && ndcY(d, tz, z1) >= yLow && Math.abs(ndcX(d, tz, x1, z1)) <= xMax;
  };
  // The closest distance that fits (the table only shrinks as the camera backs away).
  const size = Math.max(x1 - x0, z1 - z0, 1e-3);
  let lo = size * 0.1;
  let hi = size * 20;
  for (let i = 0; i < 60; i++) {
    const d = (lo + hi) / 2;
    if (fits(d)) hi = d;
    else lo = d;
  }
  return framing(centered(hi), hi);
}

/** Room a diorama asks for around the table so its scenery shows: shares of the screen's width (each side) and height. */
export interface Room {
  side: number;
  top: number;
}

/** Below this height (CSS px: a phone held sideways), a little more room around the table. */
const SHORT = 520;

/**
 * The room kept around the table on a screen: on a short one (a phone in landscape), a little more, so the scenery
 * shows past the table's edges (the arena around it, laid in screen pixels, is large next to a phone's table).
 */
export function roomOn(viewport: { w: number; h: number }, room?: Room): Room | undefined {
  if (viewport.h >= SHORT) return room;
  return { side: (room?.side ?? 0) + 0.04, top: (room?.top ?? 0) + 0.03 };
}

/** The board measured (CSS px): its size, and the heights of the HUD's three parts (opponents' bars, center strip, your bar and hand). */
export interface Measures {
  w: number;
  h: number;
  top: number;
  center: number;
  bottom: number;
}

const HUD = ["top", "center", "bottom"] as const;

/** How far a part of the HUD may grow over the table before the camera makes room for it: a share of the height, 16 px at least. */
const OVER = 0.04;

/**
 * The measures the board goes by, from those it went by (`cur`) and those taken now. In the same window, the HUD changes
 * height as the game goes (the buttons of a target to choose, a second line of commander chips): the table must not move
 * for that. A part that grows by more than a little is given its room, once: it is never taken back.
 */
export function heldMeasures(cur: Measures, next: Measures): Measures {
  if (cur.w !== next.w || cur.h !== next.h) return next;
  const over = Math.max(16, next.h * OVER);
  if (HUD.every((k) => next[k] <= cur[k] + over)) return cur;
  return {
    ...next,
    top: Math.max(cur.top, next.top),
    center: Math.max(cur.center, next.center),
    bottom: Math.max(cur.bottom, next.bottom),
  };
}

type Insets = Pick<Measures, "top" | "center" | "bottom">;
const NO_ROOM: Room = { side: 0, top: 0 };

/** Shares of the screen kept free around the table: the HUD's, and a diorama's room. */
function margins(viewport: { w: number; h: number }, insets: Insets, room: Room) {
  const h = Math.max(1, viewport.h);
  return { top: insets.top / h + room.top, bottom: insets.bottom / h, side: 0.01 + room.side };
}

/** How large the camera shows a table: its width at its middle and its height, in shares of the screen. */
function shown(table: Table, framing: Framing, aspect: number): { across: number; down: number } {
  const b = tableBounds(table);
  const vp = viewProjection(framing, aspect);
  const at = (x: number, z: number) => {
    const [cx, cy, , w] = transform(vp, [x, 0, z]);
    return { x: cx / w, y: cy / w };
  };
  return { across: (at(b.x1, 0).x - at(b.x0, 0).x) / 2, down: (at(0, b.z0).y - at(0, b.z1).y) / 2 };
}

/** The least a table kept from another window may show of the height and of the width it would have, laid out for this one. */
const KEPT = { down: 0.9, across: 0.8 };

/**
 * A table laid out for another window, seen in this one (a resize): the closest camera that shows it whole. Nothing is
 * built again: the arena stands as it is, the camera backs away or comes closer. `fits`: it looks nearly as large as the
 * one laid out for this window (`best`); otherwise it is worth laying out again.
 */
export function frameKept(
  viewport: { w: number; h: number },
  table: Table,
  insets: Insets,
  room: Room = NO_ROOM,
  best: { table: Table; framing: Framing },
): { framing: Framing; fits: boolean } {
  if (table === best.table) return { framing: best.framing, fits: true };
  const aspect = viewport.w / Math.max(1, viewport.h);
  const framing = frameTable({ aspect, bounds: tableBounds(table), margin: margins(viewport, insets, room) });
  const [kept, ideal] = [shown(table, framing, aspect), shown(best.table, best.framing, aspect)];
  return { framing, fits: kept.down >= ideal.down * KEPT.down && kept.across >= ideal.across * KEPT.across };
}

/**
 * The seats and the camera together: seen at an angle the table looks shallower than the screen, so the battlefields are
 * made deeper (larger cards) until the table fills the band the HUD leaves in height as well as in width, less the
 * `room` a diorama keeps around it (a narrower table, as on a narrower screen).
 */
export function frameSeats(
  viewport: { w: number; h: number },
  players: string[],
  insets: Insets,
  room: Room = NO_ROOM,
): { table: Table; framing: Framing; depth: number } {
  const aspect = viewport.w / Math.max(1, viewport.h);
  const margin = margins(viewport, insets, room);
  const laid = { w: viewport.w * (1 - 2 * room.side), h: viewport.h };
  const at = (depth: number) => {
    const table = seatTable(laid, players, insets, depth);
    const bounds = tableBounds(table);
    const framing = frameTable({ aspect, bounds, margin });
    const vp = viewProjection(framing, aspect);
    const y = (z: number) => {
      const [, cy, , w] = transform(vp, [0, 0, z]);
      return cy / w;
    };
    const fill = (y(bounds.z0) - y(bounds.z1)) / (2 - 2 * margin.top - 2 * margin.bottom);
    return { table, framing, depth, fill };
  };
  const flat = at(1);
  if (!(flat.fill < 0.999)) return flat;
  let lo = 1;
  let hi = 4;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid).fill < 0.999) lo = mid;
    else hi = mid;
  }
  return at(hi);
}
