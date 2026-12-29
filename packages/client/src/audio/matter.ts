/**
 * The sound of each color's matter (PLAN-AC), as the 3D board's effects are made of it (`board3d/fx/magic.ts`): fire that
 * roars and crackles, water full of bubbles, a breath of shadow, a light that shimmers, leaves, electricity; and what
 * breaks: rubble, glass. Two seconds of samples each, computed once when a game starts, then played at any pitch, length
 * and place (`scenes.ts`): one source instead of dozens of oscillators. Pure.
 */

export type Matter = "fire" | "water" | "shadow" | "light" | "leaves" | "spark" | "rubble" | "glass";

export const MATTERS: readonly Matter[] = ["fire", "water", "shadow", "light", "leaves", "spark", "rubble", "glass"];

/** Samples a second: what they hold stays under 12 kHz, for half the work and the memory. */
export const RATE = 24_000;
export const SECONDS = 2;

type Rand = () => number;

/** A small seeded generator: the same matter at every visit. */
function dice(seed: number): Rand {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One-pole low-pass, in place. */
function soften(d: Float32Array, hz: number): Float32Array {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / RATE);
  let y = 0;
  for (let i = 0; i < d.length; i++) {
    y += k * ((d[i] as number) - y);
    d[i] = y;
  }
  return d;
}

/** What a low-pass takes away, in place. */
function thin(d: Float32Array, hz: number): Float32Array {
  const low = soften(d.slice(), hz);
  for (let i = 0; i < d.length; i++) d[i] = (d[i] as number) - (low[i] as number);
  return d;
}

const hiss = (n: number, r: Rand) => Float32Array.from({ length: n }, () => r() * 2 - 1);

/** Swells at random, `rate` times a second, between `low` and 1. */
function swells(d: Float32Array, r: Rand, rate: number, low: number): Float32Array {
  const step = RATE / rate;
  let a = r();
  let b = r();
  for (let i = 0; i < d.length; i++) {
    const u = (i % step) / step;
    if (i && i % step < 1) [a, b] = [b, r()];
    const s = u * u * (3 - 2 * u);
    d[i] = (d[i] as number) * (low + (1 - low) * (a + (b - a) * s));
  }
  return d;
}

function add(d: Float32Array, o: Float32Array, k: number): Float32Array {
  for (let i = 0; i < d.length; i++) d[i] = (d[i] as number) + k * (o[i] as number);
  return d;
}

/** Grains thrown at random, `rate` a second (`fade`: fewer and fewer, softer and softer, as what breaks and settles). */
function grains(d: Float32Array, r: Rand, rate: number, fade: boolean, grain: (at: number, k: number) => void): void {
  const count = Math.round((rate * d.length) / RATE);
  for (let i = 0; i < count; i++) {
    const u = fade ? r() ** 2.6 : r();
    grain(Math.floor(u * d.length), fade ? (1 - u) ** 1.6 : 1);
  }
}

/** A tone that dies away, its pitch sliding by `slide` (share a second), added from `at` (wrapped: the matter loops). */
function ping(d: Float32Array, at: number, hz: number, life: number, gain: number, slide = 0): void {
  const n = Math.min(d.length, Math.floor(life * 5 * RATE));
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * hz * (1 + slide * t)) / RATE;
    const j = (at + i) % d.length;
    d[j] = (d[j] as number) + gain * Math.min(1, i / 24) * Math.exp(-t / life) * Math.sin(phase);
  }
}

/** A dry snap of noise. */
function snap(d: Float32Array, r: Rand, at: number, life: number, gain: number): void {
  const n = Math.floor(life * 6 * RATE);
  for (let i = 0; i < n; i++) {
    const j = (at + i) % d.length;
    d[j] = (d[j] as number) + gain * Math.exp(-i / RATE / life) * (r() * 2 - 1);
  }
}

const RECIPES: Record<Matter, (n: number, r: Rand) => Float32Array> = {
  fire(n, r) {
    const roar = swells(soften(soften(hiss(n, r), 420), 700), r, 13, 0.35);
    const breath = swells(thin(soften(hiss(n, r), 2600), 500), r, 9, 0.1);
    const d = add(add(new Float32Array(n), roar, 5), breath, 0.5);
    const pops = new Float32Array(n);
    grains(pops, r, 46, false, (at) => snap(pops, r, at, 0.0006 + 0.003 * r() ** 2, 0.25 + 1.6 * r() ** 4));
    return add(d, thin(pops, 900), 1);
  },
  water(n, r) {
    const d = add(new Float32Array(n), swells(thin(soften(hiss(n, r), 1700), 350), r, 7, 0.3), 0.55);
    grains(d, r, 78, false, (at) => {
      const size = r();
      ping(d, at, 320 + 1500 * size * size, 0.008 + 0.026 * (1 - size), 0.12 + 0.3 * r() ** 2, 6 + 14 * r());
    });
    return d;
  },
  shadow(n, r) {
    const low = swells(thin(soften(soften(hiss(n, r), 260), 380), 70), r, 3, 0.2);
    const whisper = swells(thin(soften(hiss(n, r), 1900), 1100), r, 5, 0);
    const d = add(add(new Float32Array(n), low, 6), whisper, 0.5);
    // Two low tones a hair apart: they beat (whole turns in the loop, so it has no seam).
    for (const [hz, k] of [
      [55, 0.3],
      [58.5, 0.3],
      [116.5, 0.1],
    ] as const)
      for (let i = 0; i < n; i++) d[i] = (d[i] as number) + k * Math.sin((2 * Math.PI * hz * i) / RATE);
    return d;
  },
  light(n, r) {
    const d = add(new Float32Array(n), swells(thin(hiss(n, r), 5200), r, 6, 0.2), 0.1);
    // High partials of D major, each breathing on its own.
    for (const hz of [1174.5, 1480, 1760, 2349.5, 2960, 3520, 4699, 5920]) {
      const tone = new Float32Array(n);
      const phase = r() * 6.283;
      for (let i = 0; i < n; i++) tone[i] = Math.sin((2 * Math.PI * hz * i) / RATE + phase);
      add(d, swells(tone, r, 5 + 4 * r(), 0), 240 / hz);
    }
    return d;
  },
  leaves(n, r) {
    const d = add(new Float32Array(n), swells(thin(soften(hiss(n, r), 5000), 1500), r, 8, 0.05), 0.5);
    grains(d, r, 150, false, (at) => snap(d, r, at, 0.002 + 0.006 * r(), 0.1 + 0.35 * r() ** 2));
    // A twig, now and then.
    grains(d, r, 5, false, (at) => ping(d, at, 500 + 700 * r(), 0.006, 1));
    return thin(d, 380);
  },
  spark(n, r) {
    // A hundred-hertz buzz, broken at random, and its cracks.
    const d = new Float32Array(n);
    let on = 1;
    let left = 0;
    for (let i = 0; i < n; i++) {
      if (left-- <= 0) {
        on = r() < 0.55 ? 0.3 + 0.7 * r() : 0.04;
        left = RATE * (0.004 + 0.035 * r());
      }
      const saw = 2 * (((i * 110) / RATE) % 1) - 1;
      d[i] = on * (saw * 0.5 + (r() * 2 - 1) * 0.7);
    }
    grains(d, r, 26, false, (at) => snap(d, r, at, 0.0015, 1.6));
    return thin(d, 700);
  },
  rubble(n, r) {
    const d = new Float32Array(n);
    grains(d, r, 62, true, (at, k) => snap(d, r, at, 0.006 + 0.024 * r(), k * (0.2 + 0.8 * r() ** 2)));
    soften(d, 900);
    grains(d, r, 34, true, (at, k) => ping(d, at, 90 + 260 * r(), 0.02, 0.12 * k));
    return d;
  },
  glass(n, r) {
    const d = new Float32Array(n);
    grains(d, r, 60, true, (at, k) => {
      const hz = 1900 + 5200 * r();
      const life = 0.02 + 0.09 * r() ** 2;
      const gain = k * (0.15 + 0.5 * r() ** 2);
      ping(d, at, hz, life, gain);
      ping(d, at, hz * 1.507, life * 0.6, gain * 0.5);
    });
    grains(d, r, 26, true, (at, k) => snap(d, r, at, 0.0015, 0.5 * k));
    return thin(d, 900);
  },
};

/** Those that break and settle: played from their start, once; the others loop. */
export const ONCE: ReadonlySet<Matter> = new Set(["rubble", "glass"]);

/** The samples of a matter: as loud as one another, none beyond 1, and no seam where a loop starts again. */
export function matterOf(kind: Matter): Float32Array {
  const n = RATE * SECONDS;
  const once = ONCE.has(kind);
  const join = once ? 0 : Math.round(RATE * 0.12);
  const raw = RECIPES[kind](n + join, dice(MATTERS.indexOf(kind) * 7919 + 17));
  const d = raw.slice(0, n);
  // The end of the loop runs into its start.
  for (let i = 0; i < join; i++) {
    const u = i / join;
    d[i] = (d[i] as number) * Math.sqrt(u) + (raw[n + i] as number) * Math.sqrt(1 - u);
  }
  // (What breaks is loud at its start only: measured there.)
  const heard = once ? Math.round(n * 0.2) : n;
  let sum = 0;
  for (let i = 0; i < heard; i++) sum += (d[i] as number) ** 2;
  const k = 0.22 / Math.sqrt(sum / heard || 1);
  for (let i = 0; i < n; i++) d[i] = Math.tanh((d[i] as number) * k);
  return d;
}
