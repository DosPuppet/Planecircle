/**
 * Quality of the 3D board (PLAN-W W6): three presets, and a governor that steps down when the frames are too slow
 * (it never steps up again in the session: a board that stutters once would stutter again). Pure.
 */

export type Quality = "high" | "medium" | "low";

export interface Preset {
  /** Most device pixels per CSS pixel. */
  dpr: number;
  /** Size of the shadow map (0: no shadows). */
  shadows: number;
  /** Bloom (glows and flames), drawn at half resolution. */
  bloom: boolean;
  /** Multisampling of the composed image (0: none; the renderer's own antialiasing without bloom). */
  samples: number;
  /** Pictures a second between two moves, for the arena to live (a move is drawn at the screen's own rate). */
  fps: number;
}

export const PRESETS: Record<Quality, Preset> = {
  high: { dpr: 1.5, shadows: 2048, bloom: true, samples: 4, fps: 60 },
  medium: { dpr: 1.25, shadows: 1024, bloom: true, samples: 0, fps: 30 },
  low: { dpr: 1, shadows: 0, bloom: false, samples: 0, fps: 20 },
};

/**
 * Pictures a second between two moves: an arena lives at its quality's rate, at the normal pace only (`speed` 1: not in the
 * fast test mode, nor with reduced motion). Drawn by the processor (`software`), a picture takes a second: the lowest
 * quality, where such a device starts, keeps still there.
 */
export function restRate(q: Quality, { speed, software }: { speed: number; software: boolean }): number {
  return speed !== 1 || (software && q === "low") ? 0 : PRESETS[q].fps;
}

/**
 * How long to wait (ms) before asking for the next picture, at `fps` a second, `spent` ms after this one began. The browser
 * draws at the screen's next refresh, not at once: asked for on time, a picture comes a refresh late (20 a second for 30,
 * on a 60 Hz screen). So it is asked for half a refresh early.
 */
export function nextPicture(fps: number, spent: number): number {
  return Math.max(0, 1000 / fps - 8 - spent);
}

/**
 * The arena's clock, in seconds: the time from one picture to the next, a quarter of a second at most (a page that comes
 * back from sleep, a very slow device). Where the arena keeps still between two moves, the board may rest for minutes: it
 * goes on from where it was, by the step of what moves, and nothing jumps.
 */
export class ArenaClock {
  time = 0;
  private at = 0;

  /** A picture drawn at `now` (ms); `alive`: the arena lives between moves; `dt`: the step of what moves (s). Its step. */
  tick(now: number, alive: boolean, dt: number): number {
    const step = alive ? Math.min(0.25, (now - this.at) / 1000) : dt;
    this.at = now;
    this.time += step;
    return step;
  }
}

const ORDER: Quality[] = ["high", "medium", "low"];

/** The next level down, or null at the lowest. */
export function lower(q: Quality): Quality | null {
  return ORDER[ORDER.indexOf(q) + 1] ?? null;
}

/** Too slow: the median frame of the window above this (ms), that is under about 45 frames per second. */
export const SLOW_MS = 22;
/** Frames measured before judging (about two seconds of animation). */
export const WINDOW = 90;

/**
 * Watches the frames drawn back to back (an animation: a card flying, the hand moving) and steps the quality down when
 * their median is too slow. A frame after a pause is not counted (its time includes the pause).
 */
export class Governor {
  private frames: number[] = [];

  constructor(
    public level: Quality,
    private onChange: (q: Quality) => void,
  ) {}

  /** A frame drawn `ms` after the previous one, which was drawn too (`continued`). */
  frame(ms: number, continued: boolean): void {
    if (!continued) return;
    this.frames.push(ms);
    if (this.frames.length < WINDOW) return;
    const sorted = [...this.frames].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] as number;
    this.frames = [];
    const next = median > SLOW_MS ? lower(this.level) : null;
    if (!next) return;
    this.level = next;
    this.onChange(next);
  }
}
