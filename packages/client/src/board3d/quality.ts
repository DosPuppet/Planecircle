/**
 * Quality of the 3D board (PLAN-W W6): three presets; automatic, it is tried behind the loading screen, then watched
 * during the game (never up again in the session: a board that stutters once would stutter again). Pure.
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
    const step = alive ? Math.min(0.25, Math.max(0, now - this.at) / 1000) : dt;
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

/** Too slow: the median frame of a window above this (ms), that is under about 45 frames per second. */
export const SLOW_MS = 22;

const median = (list: number[]): number => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/** The dearest picture (ms) that keeps pace with a 60 Hz screen, the page around it drawn too. */
export const PICTURE_MS = 14;

/** Frames in a row that show a quality keeps pace, and how long (ms) a graphics card may take to wake up before. */
export const TRIAL = 20;
export const WARM_UP = 2000;

/**
 * Automatic quality tried behind the loading screen, from the time between frames drawn back to back. Fast as soon as
 * enough frames in a row keep pace; slow only once the graphics card has had time to wake up: just after the loading, it
 * still runs at its idle clock and takes four or five times as long for the same picture. That time is counted in frames
 * drawn, the first left out: it holds the shaders' compiling, which the card spends idle. Null: not known yet.
 */
export class Trial {
  private frames: number[] = [];
  /** Time drawn (ms); null before the first frame. */
  private spent: number | null = null;

  frame(ms: number): void {
    if (this.spent === null) {
      this.spent = 0;
      return;
    }
    this.spent += ms;
    this.frames.push(ms);
    if (this.frames.length > TRIAL) this.frames.shift();
  }

  verdict(): "fast" | "slow" | null {
    if (this.frames.length < TRIAL) return null;
    if (median(this.frames) <= SLOW_MS) return "fast";
    return (this.spent ?? 0) > WARM_UP ? "slow" : null;
  }
}

/** Pixel ratios given up one after the other when the board slows down during a game (the arena stays as it is built). */
const SHARPNESS = [1.25, 1];

/** The next pixel ratio under `ratio`, or null when there is none to give up. */
export function softer(ratio: number): number | null {
  return SHARPNESS.find((r) => r < ratio) ?? null;
}

/** Frames measured before judging (about two seconds of animation). */
export const WINDOW = 90;
/** Slow windows in a row before anything changes: not for one busy moment. */
export const SLOW_WINDOWS = 3;

/**
 * Watches the frames drawn back to back during a game (an animation: a card flying, the hand moving) and calls `onSlow`
 * when they stay too slow, window after window. A frame after a pause is not counted (its time includes the pause).
 */
export class Governor {
  private frames: number[] = [];
  private slow = 0;

  constructor(private onSlow: () => void) {}

  /** A frame drawn `ms` after the previous one, which was drawn too (`continued`). */
  frame(ms: number, continued: boolean): void {
    if (!continued) return;
    this.frames.push(ms);
    if (this.frames.length < WINDOW) return;
    this.slow = median(this.frames) > SLOW_MS ? this.slow + 1 : 0;
    this.frames = [];
    if (this.slow < SLOW_WINDOWS) return;
    this.slow = 0;
    this.onSlow();
  }
}
