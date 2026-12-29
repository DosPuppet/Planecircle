/**
 * How the hall takes the game (PLAN-AB): it cheers at a good blow, the fire leaps, the sleeping dragon opens an eye, the
 * young mage's spell takes the colors of the last magic cast. Each feeling rises at once and fades by itself. The hall has
 * its own moments too, which come round by the clock: a log settles, a draught lays the candles down. Pure.
 */
import type { Fx3d } from "../fxmap";

/** What the hall does, each from 0 (its rest) to 1. */
export interface Mood {
  /** Everyone raises their arms. */
  cheer: number;
  /** The fire leaps. */
  flare: number;
  /** A draught: the candles bend and dim. */
  stir: number;
  /** The dragon's eye. */
  awake: number;
  /** The young mage's spell bursts. */
  burst: number;
}

export const CALM: Readonly<Mood> = { cheer: 0, flare: 0, stir: 0, awake: 0, burst: 0 };

/** How long each lasts, in seconds (to a third of its strength), and how fast it rises. */
const FADE: Mood = { cheer: 1.5, flare: 0.9, stir: 0.7, awake: 3.2, burst: 0.6 };
const RISE: Mood = { cheer: 7, flare: 16, stir: 9, awake: 5, burst: 14 };

/** The colors of magic, by the letters of mana. */
export const MAGIC: Record<string, string> = {
  W: "#ffe9b0",
  U: "#4aa8ff",
  B: "#a45cff",
  R: "#ff5a2a",
  G: "#58e070",
  C: "#c8d4e8",
};

/** What an effect of the game asks of the hall. */
export function moved(fx: Pick<Fx3d, "kind" | "amount" | "rune">): Partial<Mood> {
  switch (fx.kind) {
    case "burst":
    case "wound": {
      // A scratch, a wound, a blow to remember.
      const hard = Math.min(1, (fx.amount ?? 1) / 6);
      return { cheer: 0.25 + 0.75 * hard, flare: 0.3 + 0.7 * hard, awake: hard >= 0.8 ? 1 : 0 };
    }
    case "embers":
      return { cheer: 0.7, flare: 0.5, awake: 0.6 };
    case "clash":
      return { cheer: 0.45 };
    case "charge":
      return { cheer: 0.35, stir: 0.2 };
    case "bolt":
    case "nova":
      return { burst: 0.7, flare: 0.35, stir: 0.4 };
    case "shatter":
      return { cheer: 0.6, burst: 0.8 };
    case "crown":
      return { cheer: 0.8, flare: 0.4 };
    case "finale":
      return { cheer: 1, flare: 1, burst: 1, awake: 1 };
    case "heal":
      return { cheer: 0.4 };
    case "rune":
      return fx.rune === "ability" ? { burst: 0.35 } : { burst: 1, stir: fx.rune === "spell" ? 0.45 : 0 };
    case "spawn":
    case "depart":
    case "flip":
      return { burst: 0.4 };
    case "sweep":
      return { stir: 0.3 };
    default:
      return {};
  }
}

/** The hall's mood from one moment to the next. */
export class Temper {
  readonly now: Mood = { ...CALM };
  private asked: Mood = { ...CALM };

  feel(m: Partial<Mood>): void {
    for (const k of Object.keys(CALM) as (keyof Mood)[]) this.asked[k] = Math.max(this.asked[k], m[k] ?? 0);
  }

  step(dt: number): void {
    // (A page that comes back from sleep: one step, not minutes at once.)
    const s = Math.min(dt, 0.25);
    for (const k of Object.keys(CALM) as (keyof Mood)[]) {
      this.now[k] += (this.asked[k] - this.now[k]) * (1 - Math.exp(-RISE[k] * s));
      this.asked[k] *= Math.exp(-s / FADE[k]);
      if (this.asked[k] < 0.004) this.asked[k] = 0;
      if (this.now[k] < 0.002) this.now[k] = 0;
    }
  }
}

/** The hall's own moments: how much a log that settles lifts the fire, how strong the draught is. */
export function moments(time: number): { log: number; draught: number } {
  const since = (((time - 17) % 53) + 53) % 53;
  const blow = (((time - 38) % 71) + 71) % 71;
  return {
    log: since < 4 ? Math.min(1, since * 12) * Math.exp(-since * 1.3) : 0,
    draught: blow < 3.4 ? Math.sin((blow / 3.4) * Math.PI) ** 2 * (0.8 + 0.2 * Math.sin(blow * 9)) : 0,
  };
}
