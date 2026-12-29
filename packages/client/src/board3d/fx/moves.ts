/**
 * How the cards of the 3D board act (PLAN-AC): a card arriving flies in, turns its face to the viewer and slams down with
 * its weight; a fighter draws back, lunges and returns; one that is hit reels; one that turns over flips in the air. An act
 * is a motion on top of the card's place (which its spring keeps), a function of the time since it began. Pure.
 */
import type { Entrance } from "../../board/beats";

/** What an act adds to a card's place: a shift (world units), a lean (radians), a scale. */
export interface Offset {
  x: number;
  y: number;
  z: number;
  /** Its far edge up (it faces the viewer), its right edge down, turned clockwise as seen from above. */
  pitch: number;
  roll: number;
  yaw: number;
  scale: number;
}

export const REST: Readonly<Offset> = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0, scale: 1 };

export interface Act {
  /** Seconds it lasts. */
  life: number;
  at(t: number): Offset;
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const out = (t: number, p = 3) => 1 - (1 - t) ** p;

/** The lean at which a card faces the viewer (the camera looks down at 52 degrees). */
const FACING = 0.55;
/** What follows a card's landing: it rocks and settles. */
export const SETTLE = 0.3;

/** Where a card comes from: its shift from its place, its lean and its size there (a card of the hand faces the viewer). */
export interface Origin {
  x: number;
  y: number;
  z: number;
  pitch?: number;
  scale?: number;
}

/**
 * A card coming to its place from `from`, on the table after `time` seconds. `weight`: how high it is held up and how hard
 * it falls.
 */
export function arrive(from: Origin, time: number, how: Entrance, weight: number): Act {
  const top = { slam: 0.75 + 0.95 * weight, drift: 0.55, descend: 2.6, drop: 0.45 }[how];
  // The share of the flight spent coming over its place; the rest is the fall.
  const fall = { slam: 0.7, drift: 0.35, descend: 0.15, drop: 0.55 }[how];
  const face = { slam: 1, drift: 0.7, descend: 1.1, drop: 0.45 }[how] * FACING;
  const side = clamp(-from.x * 0.09, -0.4, 0.4);
  const slam = how === "slam" || how === "drop";
  return {
    life: time + SETTLE,
    at(t) {
      if (t >= time) {
        // Down: a short rocking, all the more as it is heavy.
        const s = (t - time) / SETTLE;
        if (s >= 1 || !slam) return { ...REST };
        const rock = Math.exp(-5 * s) * Math.sin(s * Math.PI * 3) * (0.35 + weight);
        return { ...REST, y: Math.abs(rock) * 0.07, pitch: rock * 0.09, roll: rock * 0.05 };
      }
      const u = clamp(t / time);
      const over = smooth(clamp(u / fall));
      const down = clamp((u - fall) / (1 - fall));
      const drop = slam ? down ** 2.4 : smooth(down);
      // Held up over its place, its face to the viewer, then let go.
      const hold = how === "descend" ? top : mix(from.y, top, out(clamp(u / fall)));
      const lean = how === "descend" ? 1 : out(clamp(u / (fall * 0.8)));
      return {
        x: from.x * (1 - over),
        z: from.z * (1 - over),
        y: hold * (1 - drop),
        pitch: mix(from.pitch ?? 0, face, lean) * (1 - drop * 1.12),
        roll: side * Math.sin(Math.PI * clamp(u / fall)),
        yaw: how === "descend" ? (1 - smooth(u)) * -0.7 : 0,
        scale: mix(from.scale ?? 1, 1, over) * (1 + (0.1 + 0.12 * weight) * Math.sin(Math.PI * clamp(u * 0.95))),
      };
    },
  };
}

/** A card that takes shape where it lies (a token): it floats down the last of the way. */
export function condense(time: number): Act {
  return {
    life: time,
    at(t) {
      const u = clamp(t / time);
      const left = 1 - smooth(u);
      return { ...REST, y: 0.45 * left, pitch: 0.35 * left, yaw: 0.25 * left, scale: 1 - 0.18 * left };
    },
  };
}

/**
 * A fighter's lunge towards (`dx`, `dz`), its blow after `hit` seconds: drawn back first, thrown forward, then home.
 * `reach`: how much of the way it goes.
 */
export function strike(dx: number, dz: number, hit: number, reach = 1): Act {
  const life = hit + 0.42;
  const back = 0.38;
  const side = clamp(-dx * 0.08, -0.3, 0.3);
  // Nose down towards what it strikes: its far edge if that is up the table, the near one if it is down.
  const nose = (dz < 0 ? -1 : 1) * 0.3;
  return {
    life,
    at(t) {
      const u = t / hit;
      let go: number;
      let lift: number;
      if (u < back) {
        // Drawing back and up.
        go = -0.1 * Math.sin((u / back) * (Math.PI / 2));
        lift = 0.3 * out(u / back);
      } else if (u < 1) {
        const k = ((u - back) / (1 - back)) ** 1.9;
        go = mix(-0.1, 1, k);
        lift = mix(0.3, 0.2, k);
      } else {
        const k = smooth(clamp((t - hit - 0.04) / (life - hit - 0.04)));
        go = 1 - k;
        lift = 0.2 * (1 - k) + 0.12 * Math.sin(Math.PI * k);
      }
      const tilt = u < 1 ? Math.max(0, go) : go * 0.4;
      return {
        x: dx * reach * go,
        z: dz * reach * go,
        y: lift,
        pitch: nose * tilt - (u < back ? nose * 0.5 * (u / back) : 0),
        roll: side * tilt,
        yaw: 0,
        scale: 1 + 0.08 * Math.max(0, go),
      };
    },
  };
}

/** A card hit from the direction (`dx`, `dz`) goes: thrown back, its near edge up, then home. `hard`: 0 to 1. */
export function reel(dx: number, dz: number, hard: number): Act {
  const n = Math.hypot(dx, dz) || 1;
  const throwing = 0.1 + 0.3 * hard;
  return {
    life: 0.5 + 0.2 * hard,
    at(t) {
      const life = 0.5 + 0.2 * hard;
      const u = clamp(t / life);
      // Out in a tenth of the time, back in the rest, shivering.
      const away = u < 0.12 ? out(u / 0.12) : (1 - (u - 0.12) / 0.88) ** 2.2;
      const shiver = Math.sin(u * 42) * (1 - u) ** 2 * (0.03 + 0.05 * hard);
      return {
        x: (dx / n) * throwing * away + shiver,
        z: (dz / n) * throwing * away,
        y: (0.14 + 0.3 * hard) * away,
        pitch: (dz / n) * -0.5 * away * (0.4 + hard),
        roll: (dx / n) * 0.5 * away * (0.4 + hard) + shiver * 2,
        yaw: shiver * 1.5,
        scale: 1,
      };
    },
  };
}

/** An attacker is declared: it rears up and comes down on its new place. */
export function rear(): Act {
  return {
    life: 0.42,
    at(t) {
      const u = clamp(t / 0.42);
      const up = Math.sin(Math.PI * u ** 0.75);
      return { ...REST, y: 0.42 * up, pitch: 0.38 * up, scale: 1 + 0.07 * up };
    },
  };
}

/** A card turning over (a transformation, one turned face up): half a turn done when it shows its new face. */
export function flip(time: number): Act {
  return {
    life: time,
    at(t) {
      const u = clamp(t / time);
      const up = Math.sin(Math.PI * u);
      // From its back to its face: a whole turn, its edge to the viewer at a quarter and at three quarters.
      return { ...REST, y: 0.95 * up, pitch: 0.4 * up, roll: smooth(u) * Math.PI * 2, scale: 1 + 0.14 * up };
    },
  };
}

/** When a turning card's face changes: its back is up (share of the time). */
export const FLIPPED = 0.5;

/** A card about to burn, or to be taken away: lifted off the table (its neighbors close ranks under it), held, gone. */
export function linger(life: number, height: number): Act {
  return {
    life,
    at(t) {
      const up = out(clamp(t / 0.3));
      return { ...REST, y: height * up, pitch: 0.12 * up };
    },
  };
}

/** Taken away: it rises and turns, faster and faster, its face to the viewer. */
export function rise(time: number, height: number, turn: number): Act {
  return {
    life: time,
    at(t) {
      const u = clamp(t / time);
      const k = u ** 1.7;
      return { ...REST, y: height * k + 0.2 * out(clamp(u * 3)), pitch: FACING * smooth(u), yaw: turn * k, scale: 1 - 0.35 * k };
    },
  };
}

/** The sum of the acts a card plays, each at its own time; null once all are over. */
export function perform(acts: readonly { start: number; act: Act }[], now: number): Offset | null {
  let sum: Offset | null = null;
  for (const { start, act } of acts) {
    const t = now - start;
    if (t < 0 || t >= act.life) continue;
    const o = act.at(t);
    if (!sum) sum = { ...o };
    else {
      sum.x += o.x;
      sum.y += o.y;
      sum.z += o.z;
      sum.pitch += o.pitch;
      sum.roll += o.roll;
      sum.yaw += o.yaw;
      sum.scale *= o.scale;
    }
  }
  return sum;
}
