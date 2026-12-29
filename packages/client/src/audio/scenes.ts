/**
 * The sounds of the 3D board's effects (PLAN-AC, `board3d/fx/stage.ts`), one scene for one scene: the same matter as what
 * is seen (`matter.ts`), as strong, as long, on the same side. Who plays what, and when: `fxSounds.ts`. Notes stay in D, as
 * every cue of the game (`synth.ts`).
 */
import { bell, brass, busOf, heardFrom, hz, matter, noise, osc, pad, pluck, retune, thump, voice, warm } from "./instruments";
import { MATTERS, type Matter } from "./matter";

export type SceneId =
  | "invoke"
  | "gather"
  | "flight"
  | "blast"
  | "lunge"
  | "blow"
  | "wound"
  | "hurt"
  | "mend"
  | "arrive"
  | "landing"
  | "alight"
  | "descend"
  | "settle"
  | "condense"
  | "burn"
  | "exile"
  | "bounce"
  | "phase"
  | "stomp"
  | "grow"
  | "wither"
  | "flip"
  | "bind"
  | "shatter"
  | "mana"
  | "crown"
  | "breeze"
  | "finale";

/** What a scene is made of: the color of its magic, how strong (0 to 1), how long (s), its rank in a series, its side. */
export interface Shape {
  color?: string;
  power?: number;
  time?: number;
  rank?: number;
  /** From -1 (left) to 1 (right); `to`: where it goes in `time`. */
  side?: number;
  to?: number;
}

/** How long a scene lasts when nothing says it (the listening panel): as on the table. */
const LONG: Partial<Record<SceneId, number>> = {
  gather: 0.9,
  flight: 0.36,
  lunge: 0.2,
  burn: 0.95,
  exile: 0.8,
  bounce: 0.8,
  phase: 0.8,
  flip: 0.27,
  bind: 0.32,
  breeze: 1.15,
};

type Color = "W" | "U" | "B" | "R" | "G" | "C";
const OF: Record<Color, Matter> = { W: "light", U: "water", B: "shadow", R: "fire", G: "leaves", C: "spark" };
/** As loud as one another to the ear: a hiss is heard more than a rumble. */
const EVEN: Record<Color, number> = { W: 0.75, U: 1.05, B: 1.9, R: 1.2, G: 0.8, C: 0.6 };
/** D major pentatonic, from D5. */
const SCALE = [74, 76, 78, 81, 83, 86, 88, 90, 93];

/** Computes the matters in advance. */
export const warmScenes = (c: BaseAudioContext) => warm(c, MATTERS);

/** Plays scene `id` at context time `t`, `level` × its own level, on `out`. */
export function playScene(c: BaseAudioContext, out: AudioNode, id: SceneId, t: number, level = 1, shape: Shape = {}): void {
  retune();
  const { power: p = 0.4, side = 0, rank = 0 } = shape;
  const color = (shape.color && shape.color in OF ? shape.color : "C") as Color;
  const time = Math.max(0.08, shape.time ?? LONG[id] ?? 0.5);
  const b = heardFrom(busOf(c, out), t, side, shape.to, time);
  const g = (x: number) => x * level;
  const own = OF[color];
  const e = EVEN[color];

  /** The magic of a color strikes: what its splash is made of. */
  const splash = (at: number, k: number) => {
    const s = (x: number) => g(x * k * { W: 0.8, U: 1.1, B: 1.2, R: 1, G: 1.4, C: 1.4 }[color]);
    switch (color) {
      case "R": // a ball of fire
        matter(b, at, "fire", {
          gain: s(0.5),
          attack: 0.006,
          hold: 0.06,
          decay: 0.55 + 0.6 * p,
          freq: 7000,
          to: 700,
          rate: 1.15,
        });
        noise(b, at, { type: "lowpass", freq: 3200, to: 160, dur: 0.35 + 0.35 * p, gain: s(0.28) });
        break;
      case "U": // a wave that breaks
        matter(b, at, "water", { gain: s(0.42), attack: 0.02, decay: 0.7 + 0.4 * p, rate: 0.85, rateTo: 1.25, freq: 6000 });
        noise(b, at, { type: "bandpass", freq: 2600, to: 700, q: 0.7, dur: 0.4 + 0.3 * p, gain: s(0.26), attack: 0.02 });
        bell(b, at + 0.03, 88, { ratio: 2, index: 0.8, gain: s(0.05), dur: 0.8 });
        bell(b, at + 0.11, 83, { ratio: 2, index: 0.8, gain: s(0.045), dur: 0.8 });
        break;
      case "B": // a hollow, a breath
        matter(b, at, "shadow", { gain: s(0.6), attack: 0.03, decay: 1 + 0.5 * p, rate: 1.2, rateTo: 0.6, send: 0.5 });
        bell(b, at, 50, { ratio: 1.41, index: 3, gain: s(0.12), dur: 1.1, send: 0.6 });
        noise(b, at, { type: "bandpass", freq: 900, to: 180, q: 1.2, dur: 0.5, gain: s(0.2), attack: 0.03, send: 0.5 });
        break;
      case "W": // a flash that rings
        matter(b, at, "light", { gain: s(0.32), attack: 0.004, decay: 0.9 + 0.4 * p, send: 0.6 });
        for (const n of [74, 81, 86]) bell(b, at, n, { gain: s(0.07), index: 1.6, dur: 1.1, send: 0.6 });
        noise(b, at, { type: "highpass", freq: 5000, dur: 0.18, gain: s(0.1), send: 0.6 });
        break;
      case "G": // wood that cracks, leaves
        matter(b, at, "leaves", { gain: s(0.36), attack: 0.005, decay: 0.6 + 0.4 * p, rate: 0.9 });
        pluck(b, at, 50, { gain: s(0.3), dur: 0.4 });
        pluck(b, at + 0.045, 57, { gain: s(0.22), dur: 0.35 });
        noise(b, at, { type: "bandpass", freq: 1500, q: 1.4, dur: 0.05, gain: s(0.35) });
        break;
      case "C": // a discharge
        matter(b, at, "spark", { gain: s(0.34), attack: 0.002, decay: 0.32 + 0.3 * p, rate: 1.2, rateTo: 0.8 });
        bell(b, at, 69, { ratio: 2.76, index: 3, gain: s(0.09), dur: 0.8 });
        noise(b, at, { type: "highpass", freq: 3000, dur: 0.05, gain: s(0.3) });
        break;
    }
  };

  switch (id) {
    case "invoke": {
      // The circle writes itself on the mat, what it is made of rises, three threads leave for the stack.
      const long = 0.75 + 0.45 * p;
      matter(b, t, own, {
        gain: g((0.12 + 0.13 * p) * e),
        attack: 0.28,
        hold: 0.1,
        decay: long,
        freq: 900,
        to: 6000,
        rate: 0.9,
        rateTo: 1.15,
        send: 0.4,
      });
      for (let i = 0; i < 3; i++)
        noise(b, t + 0.2 + i * 0.07, {
          type: "bandpass",
          freq: 700,
          to: 3000,
          q: 2.5,
          dur: 0.12,
          attack: 0.18,
          gain: g(0.05 + 0.03 * p),
        });
      if (p > 0.55) thump(b, t, { from: 80, to: 40, gain: g(0.3 * p), dur: 0.5, send: 0.4 });
      break;
    }
    case "gather": {
      // It draws in, faster and faster, then holds its breath: what comes next cuts it.
      const rise = Math.max(0.08, time - 0.04);
      matter(b, t, own, {
        gain: g((0.2 + 0.18 * p) * e),
        swell: true,
        attack: rise,
        decay: 0.09,
        rate: 0.65,
        rateTo: 1.35,
        freq: 500,
        to: 7000,
      });
      for (const [n, k] of [
        [50, 1],
        [57, 0.7],
      ] as const) {
        const o = osc(b, "sawtooth", hz(n), t, t + time + 0.1);
        o.frequency.exponentialRampToValueAtTime(hz(n + 12), t + rise);
        const low = c.createBiquadFilter();
        low.type = "lowpass";
        low.frequency.setValueAtTime(200, t);
        low.frequency.exponentialRampToValueAtTime(1600, t + rise);
        const v = voice(b, 0.4);
        v.gain.setValueAtTime(0.0005, t);
        v.gain.exponentialRampToValueAtTime(g((0.02 + 0.03 * p) * k), t + rise);
        v.gain.exponentialRampToValueAtTime(0.0001, t + rise + 0.07);
        o.connect(low).connect(v);
      }
      break;
    }
    case "flight": {
      // It passes overhead, louder as it nears what it strikes.
      matter(b, t, own, {
        gain: g((0.24 + 0.2 * p) * e),
        swell: true,
        attack: time * 0.9,
        decay: 0.1,
        rate: 1.25,
        rateTo: 0.95,
        send: 0.3,
      });
      noise(b, t, {
        type: "bandpass",
        freq: 600,
        to: 2400,
        q: 1.1,
        attack: time * 0.85,
        dur: time * 0.25,
        gain: g(0.12 + 0.12 * p),
      });
      break;
    }
    case "blast":
      splash(t, 0.7 + 0.5 * p);
      thump(b, t, { from: 130 - 30 * p, to: 42 - 10 * p, gain: g(0.28 + 0.5 * p), dur: 0.22 + 0.35 * p });
      if (p > 0.3) matter(b, t + 0.05, "rubble", { gain: g(0.38 * (p - 0.25)), decay: 0.9, hold: 0.3, rate: 0.9 });
      break;
    case "lunge": // the air it cuts, up to its blow
      noise(b, t, {
        type: "bandpass",
        freq: 350,
        to: 1900 + 900 * p,
        q: 1.3,
        attack: time * 0.85,
        dur: 0.1,
        gain: g(0.16 + 0.14 * p),
      });
      break;
    case "blow": // a body against another
      thump(b, t, { from: 165 - 50 * p, to: 48 - 12 * p, gain: g(0.42 + 0.4 * p), dur: 0.2 + 0.28 * p });
      noise(b, t, { type: "lowpass", freq: 2600, to: 500, dur: 0.07 + 0.05 * p, gain: g(0.3) });
      bell(b, t, 45, { ratio: 1.41, index: 5, gain: g(0.05 + 0.07 * p), dur: 0.3, send: 0.2 });
      matter(b, t, own, { gain: g((0.1 + 0.12 * p) * e), decay: 0.3 + 0.3 * p, freq: 5000, to: 900 });
      if (p > 0.3) matter(b, t + 0.03, "rubble", { gain: g(0.34 * (p - 0.25)), decay: 0.7, hold: 0.25, rate: 1.05 });
      break;
    case "wound": // a rival is struck, over there
      thump(b, t, { from: 120 - 30 * p, to: 40, gain: g(0.4 + 0.35 * p), dur: 0.3 + 0.25 * p, send: 0.3 });
      noise(b, t, { type: "lowpass", freq: 1500, to: 200, dur: 0.22 + 0.2 * p, gain: g(0.2 + 0.1 * p), send: 0.3 });
      splash(t, 0.4 + 0.3 * p);
      break;
    case "hurt": // you are struck: it goes through the table, and a heart answers
      thump(b, t, { from: 95, to: 27, gain: g(0.65 + 0.35 * p), dur: 0.5 + 0.4 * p, send: 0.2 });
      noise(b, t, { type: "lowpass", freq: 1100, to: 90, dur: 0.4 + 0.3 * p, gain: g(0.28 + 0.14 * p) });
      splash(t, 0.35 + 0.35 * p);
      pad(b, t, [38, 39], { dur: 0.5 + 0.4 * p, gain: g(0.05), attack: 0.02, cutoff: 700, send: 0.3 });
      thump(b, t + 0.34, { from: 60, to: 34, gain: g(0.3 + 0.2 * p), dur: 0.22 });
      thump(b, t + 0.5, { from: 54, to: 32, gain: g(0.2 + 0.15 * p), dur: 0.26 });
      break;
    case "mend": // light runs up the edge of the mat, leaves follow it
      for (let i = 0; i < 4 + Math.round(3 * p); i++)
        bell(b, t + i * 0.065, SCALE[Math.min(i + 1, SCALE.length - 1)] as number, {
          gain: g(0.075),
          index: 0.9,
          dur: 1.1,
          send: 0.6,
        });
      matter(b, t, "light", { gain: g(0.09 + 0.07 * p), attack: 0.3, decay: 1.1, send: 0.6 });
      matter(b, t, "leaves", { gain: g(0.05 + 0.04 * p), attack: 0.2, decay: 0.7, rate: 1.1 });
      pad(b, t, [62, 66, 69], { dur: 1, gain: g(0.02), attack: 0.25, cutoff: 2500 });
      break;
    case "arrive": // it comes down through the air, its magic behind it
      noise(b, t, { type: "bandpass", freq: 2600, to: 380, q: 1.4, attack: time * 0.9, dur: 0.12, gain: g(0.07 + 0.16 * p) });
      matter(b, t, own, { gain: g((0.07 + 0.1 * p) * e), swell: true, attack: time, decay: 0.12, rate: 1.15, rateTo: 0.9 });
      if (p > 0.72) pad(b, t, [50, 57], { attack: time, dur: 0.4, gain: g(0.05), cutoff: 900, send: 0.5 });
      break;
    case "landing": {
      // By its weight: from a tap on the wood to a dragon's fall. The card itself is a recorded sound, played with it.
      thump(b, t, { from: 125 - 45 * p, to: 52 - 22 * p, gain: g(0.2 + 0.7 * p), dur: 0.16 + 0.5 * p, send: 0.12 + 0.2 * p });
      noise(b, t, { type: "lowpass", freq: 1300, to: 140, dur: 0.2 + 0.5 * p, gain: g(0.08 + 0.24 * p) });
      matter(b, t, own, { gain: g((0.1 + 0.14 * p) * e), decay: 0.5 + 0.6 * p, freq: 6000, to: 1200, send: 0.35 });
      if (p > 0.3) matter(b, t + 0.02, "rubble", { gain: g(0.45 * (p - 0.25)), decay: 0.9, hold: 0.3, rate: 1.1 - 0.35 * p });
      if (p > 0.72) {
        thump(b, t + 0.03, { from: 60, to: 26, gain: g(0.6), dur: 0.9, send: 0.4 });
        brass(b, t + 0.02, 38, { gain: g(0.11), dur: 1, send: 0.5 });
        brass(b, t + 0.02, 45, { gain: g(0.08), dur: 0.9, send: 0.5 });
      }
      break;
    }
    case "alight": // an enchantment settles
      [69, 74, 81].forEach((n, i) => {
        bell(b, t + i * 0.05, n, { gain: g(0.06), index: 0.8, dur: 1.4, send: 0.7 });
      });
      matter(b, t, own, { gain: g((0.13 + 0.1 * p) * e), attack: 0.05, decay: 1.1, freq: 5000, to: 1500, send: 0.6 });
      thump(b, t, { from: 80, to: 48, gain: g(0.14), dur: 0.25 });
      break;
    case "descend": // a planeswalker: the light first, then a chord
      for (const [i, n] of [62, 69, 74, 78, 86].entries())
        bell(b, t + i * 0.03, n, { gain: g(0.08), index: 1.2, dur: 2, send: 0.7 });
      pad(b, t, [50, 57, 66], { attack: 0.06, dur: 1.6, gain: g(0.06), cutoff: 2000 });
      brass(b, t, 50, { gain: g(0.1), dur: 0.9, send: 0.5 });
      matter(b, t, own, { gain: g(0.22 * e), attack: 0.02, decay: 1.2, send: 0.5 });
      thump(b, t, { from: 85, to: 34, gain: g(0.45), dur: 0.6, send: 0.3 });
      break;
    case "settle": {
      // A land: its color takes the ground around it.
      thump(b, t, { from: 95, to: 50, gain: g(0.26), dur: 0.22 });
      matter(b, t, own, { gain: g(0.2 * e), attack: 0.05, hold: 0.1, decay: 1, freq: 4500, to: 1200, send: 0.4 });
      const note = { W: 81, U: 78, B: 57, R: 62, G: 69, C: 74 }[color];
      if (color === "G" || color === "R") pluck(b, t + 0.02, note, { gain: g(0.13), dur: 0.8, send: 0.5 });
      else
        bell(b, t + 0.02, note, { gain: g(0.055), index: 0.9, dur: 1.2, send: 0.6, ...(color === "B" ? { ratio: 1.41 } : {}) });
      break;
    }
    case "condense": // a token: what gathers there closes on itself
      matter(b, t, own, {
        gain: g((0.16 + 0.1 * p) * e),
        swell: true,
        attack: time,
        decay: 0.1,
        rate: 0.8,
        rateTo: 1.4,
        freq: 1200,
        to: 7000,
      });
      bell(b, t + time, SCALE[rank % 5] as number, { gain: g(0.07), index: 1, dur: 0.7, send: 0.5 });
      thump(b, t + time, { from: 120, to: 60, gain: g(0.16 + 0.25 * p), dur: 0.16 });
      break;
    case "burn": {
      // A card dies: it catches, burns away from a point outwards, falls to ashes; its last light leaves for the graveyard.
      // (Colorless and white kills burn like any fire, as they look.)
      const fire = color === "C" || color === "W" ? "fire" : own;
      const k = fire === "fire" ? EVEN.R : e;
      matter(b, t, fire, {
        gain: g((0.26 + 0.18 * p) * k),
        attack: 0.1,
        hold: time * 0.35,
        decay: time * 0.75,
        freq: 6500,
        to: 700,
        rate: 1.1,
        rateTo: 0.75,
        send: 0.35,
      });
      if (fire !== "fire")
        matter(b, t, "fire", { gain: g(0.1 + 0.06 * p), attack: 0.1, hold: time * 0.3, decay: time * 0.6, freq: 5000, to: 900 });
      pluck(b, t, 57, { gain: g(0.13), dur: 0.9, send: 0.5 });
      pluck(b, t + 0.16, 53, { gain: g(0.12), dur: 1.1, send: 0.5 });
      noise(b, t + time * 0.62, {
        type: "bandpass",
        freq: 800,
        to: 2600,
        q: 5,
        attack: 0.25,
        dur: 0.3,
        gain: g(0.09),
        send: 0.7,
      });
      if (p > 0.6) thump(b, t, { from: 70, to: 30, gain: g(0.45 * p), dur: 0.7, send: 0.4 });
      break;
    }
    case "exile": // taken up in a pillar of light
      matter(b, t, "light", { gain: g(0.24), attack: 0.2, hold: time * 0.4, decay: 0.8, rate: 0.9, rateTo: 1.5, send: 0.7 });
      [74, 81, 86, 90].forEach((n, i) => {
        bell(b, t + i * time * 0.2, n, { gain: g(0.065), index: 0.9, dur: 1.3, send: 0.7 });
      });
      noise(b, t, { type: "highpass", freq: 2500, to: 8000, attack: time * 0.6, dur: 0.5, gain: g(0.05), send: 0.7 });
      break;
    case "bounce": // it lifts off a ripple, and goes back to a hand
      matter(b, t, color === "W" ? "light" : "water", {
        gain: g(0.22),
        attack: 0.06,
        decay: 0.7,
        rate: 0.9,
        rateTo: 1.5,
        send: 0.4,
      });
      noise(b, t, { type: "bandpass", freq: 500, to: 3600, q: 1.6, attack: time * 0.6, dur: 0.25, gain: g(0.16) });
      bell(b, t, 78, { ratio: 2, index: 0.8, gain: g(0.06), dur: 0.8 });
      bell(b, t + time * 0.3, 83, { ratio: 2, index: 0.8, gain: g(0.06), dur: 0.8 });
      break;
    case "phase": // it thins out where it lies
      matter(b, t, "spark", {
        gain: g(0.09),
        attack: 0.1,
        hold: 0.2,
        decay: time * 0.7,
        rate: 0.7,
        rateTo: 1.8,
        type: "bandpass",
        freq: 1500,
        to: 5000,
        q: 2,
      });
      for (const n of [74, 74.4, 81]) {
        const o = osc(b, "sine", hz(n), t, t + time + 0.5);
        const v = voice(b, 0.7);
        v.gain.setValueAtTime(0.0001, t);
        v.gain.linearRampToValueAtTime(g(0.06), t + time * 0.4);
        v.gain.exponentialRampToValueAtTime(0.0001, t + time + 0.4);
        o.connect(v);
      }
      break;
    case "stomp": // an attacker falls back on its feet
      thump(b, t, { from: 105 - 30 * p, to: 46 - 14 * p, gain: g(0.26 + 0.45 * p), dur: 0.2 + 0.3 * p, send: 0.2 });
      noise(b, t, { type: "lowpass", freq: 1300, to: 180, dur: 0.15 + 0.25 * p, gain: g(0.2 + 0.2 * p) });
      break;
    case "grow": // threads wind up around it
      for (let i = 0; i < 3 + Math.round(3 * p); i++)
        pluck(b, t + i * 0.075, (SCALE[i] as number) - 12, { gain: g(0.16), dur: 0.5, send: 0.4 });
      matter(b, t, "leaves", { gain: g(0.09), attack: 0.35, decay: 0.35, rate: 0.9, rateTo: 1.4 });
      bell(b, t + 0.42, 86, { gain: g(0.05), index: 0.9, dur: 0.9, send: 0.6 });
      break;
    case "wither": // a dark falls on it
      [65, 62, 56].forEach((n, i) => {
        pluck(b, t + i * 0.1, n, { gain: g(0.15), dur: 0.5, send: 0.4 });
      });
      matter(b, t, "shadow", { gain: g(0.36), attack: 0.08, decay: 0.8, rate: 1.4, rateTo: 0.7, send: 0.4 });
      break;
    case "flip": // up in the air, a chime as it shows its other face (`time`), then down
      noise(b, t, { type: "bandpass", freq: 450, to: 2600, q: 1.5, attack: time * 0.8, dur: 0.12, gain: g(0.17) });
      bell(b, t + time, 81, { ratio: 2, index: 1.2, gain: g(0.09), dur: 1, send: 0.6 });
      bell(b, t + time + 0.03, 86, { ratio: 2, index: 1, gain: g(0.07), dur: 1, send: 0.6 });
      matter(b, t + time, own, { gain: g(0.16 * e), decay: 0.6, send: 0.5 });
      break;
    case "bind": // threads run from one card to the other, which rings
      noise(b, t, { type: "bandpass", freq: 900, to: 3200, q: 3, attack: time * 0.9, dur: 0.08, gain: g(0.11) });
      matter(b, t, own, { gain: g(0.1 * e), swell: true, attack: time, decay: 0.2 });
      bell(b, t + time, 69, { ratio: 2.76, index: 2, gain: g(0.1), dur: 0.9, send: 0.5 });
      bell(b, t + time, 81, { ratio: 2, index: 1, gain: g(0.05), dur: 0.9, send: 0.5 });
      break;
    case "shatter": // a spell breaks on the stack
      matter(b, t, "glass", { gain: g(0.42), hold: 0.5, decay: 1, rate: 0.95, send: 0.4 });
      noise(b, t, { type: "highpass", freq: 2600, dur: 0.09, gain: g(0.28) });
      [86, 81, 77].forEach((n, i) => {
        bell(b, t + i * 0.06, n, { ratio: 2, index: 1.5, gain: g(0.08), dur: 0.5 });
      });
      matter(b, t, own, { gain: g(0.16 * e), decay: 0.6, freq: 6000, to: 400, rate: 1.1, rateTo: 0.6 });
      noise(b, t, { type: "bandpass", freq: 2600, to: 260, q: 2, dur: 0.5, gain: g(0.16), attack: 0.02 });
      break;
    case "mana": {
      // A drop of it leaves its land: lands tapped together climb the scale.
      const n = (SCALE[rank % SCALE.length] as number) - (color === "B" || color === "G" || color === "R" ? 12 : 0);
      if (color === "G" || color === "R") pluck(b, t, n, { gain: g(0.16), dur: 0.35, send: 0.4 });
      else
        bell(b, t, n, { ratio: color === "U" ? 2 : color === "W" ? 3.5 : 1.41, index: 0.9, gain: g(0.065), dur: 0.5, send: 0.5 });
      matter(b, t, own, { gain: g(0.09 * e), attack: 0.03, decay: 0.3, rate: 1.2 });
      break;
    }
    case "crown": // a crown comes down
      for (const [i, n] of [62, 66, 69].entries()) brass(b, t + i * 0.09, n, { gain: g(0.075), dur: 0.5, send: 0.5 });
      for (const [i, n] of [81, 86, 90].entries())
        bell(b, t + 0.27 + i * 0.05, n, { gain: g(0.07), index: 1.2, dur: 1.5, send: 0.7 });
      matter(b, t + 0.2, "light", { gain: g(0.13), attack: 0.1, decay: 1, send: 0.6 });
      break;
    case "breeze": // the light of a new turn crosses the mat
      noise(b, t, {
        type: "bandpass",
        freq: 420,
        to: 1500,
        q: 0.9,
        attack: time * 0.45,
        dur: time * 0.5,
        gain: g(0.1),
        send: 0.4,
      });
      matter(b, t, "light", { gain: g(0.05), attack: time * 0.4, decay: time * 0.6, send: 0.6 });
      break;
    case "finale": // the winner's side shines, for a while
      for (let i = 0; i < 14; i++)
        bell(b, t + 0.15 * i + Math.random() * 0.08, SCALE[Math.floor(Math.random() * SCALE.length)] as number, {
          gain: g(0.035 + 0.02 * Math.random()),
          index: 0.9,
          dur: 0.9,
          send: 0.8,
        });
      matter(b, t, "light", { gain: g(0.14), attack: 0.5, hold: 0.8, decay: 1.4, send: 0.7 });
      break;
  }
}
