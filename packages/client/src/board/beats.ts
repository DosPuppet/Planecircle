/**
 * The beats of the 3D board (PLAN-AC): its cards take time to fly, to land and to strike, so what is heard and what is
 * written wait for them. Shared by the sounds (`fxSounds.ts`), the numbers (`playEffects`) and the effects
 * (`fxmap.ts`), so the three land together. The DOM board has none: everything happens as the update comes. Pure.
 */
import type { CardFace, GameEvent } from "@mtgx/engine";

/** Seconds from one visible effect to the next, and the last one's delay at most. */
export const STEP = 0.22;
export const MAX_DELAY = 2.2;

/** How long the scenes of the 3D board take (s, `board3d/fx/stage.ts`): their sounds last as long (`fxSounds.ts`). */
export const ACTS = {
  /** From the start of a lunge to its blow, of a blocker's bound to its attacker, of an attacker's rearing to its fall. */
  strike: 0.2,
  guard: 0.16,
  rear: 0.34,
  /** A dying card burns, one taken away leaves, a token takes shape, a card turns over. */
  burn: 0.95,
  leave: 0.8,
  condense: 0.55,
  turn: 0.6,
  /** Threads reach what they take hold of; the light of a new turn crosses a mat. */
  bind: 0.32,
  sweep: 1.15,
} as const;

export interface Beats {
  /** From the start of a fighter's lunge to its blow (s). */
  strike: number;
  /** From a permanent's leaving the stack or the hand to its landing on the table (s). */
  landing(card: Weighed | undefined): number;
}

/** No wait: the DOM board, reduced motion. */
export const AT_ONCE: Beats = { strike: 0, landing: () => 0 };

/** What a card weighs by: its cost, its type, its strength. */
export type Weighed = Pick<CardFace, "manaCost" | "typeLine" | "basePower">;

/** Mana value of a printed cost ("{2}{G}{U}": 4; X: 0; a hybrid symbol: its larger half). */
export function manaValue(cost: string | undefined): number {
  let sum = 0;
  for (const [, symbol = ""] of (cost ?? "").matchAll(/\{([^}]+)\}/g)) {
    const n = Number.parseInt(symbol, 10);
    sum += Number.isNaN(n) ? (/^[XYZ]$/.test(symbol) ? 0 : 1) : n;
  }
  return sum;
}

/** How heavy a card falls, from 0 (a land, a small creature) to 1 (a dragon): its cost or its strength; a legend, more. */
export function weightOf(card: Weighed | undefined): number {
  if (!card) return 0.2;
  const size = Math.max(manaValue(card.manaCost), Math.min(9, card.basePower ?? 0));
  const legend = /\bLegendary\b/.test(card.typeLine) && !/\bLand\b/.test(card.typeLine) ? 0.2 : 0;
  return Math.min(1, Math.max(0.1, (size - 1) / 6) + legend);
}

/** How a permanent comes to the table. */
export type Entrance = "slam" | "drift" | "descend" | "drop";

/** An enchantment floats down, a planeswalker comes from above, a land is put down; anything else falls with its weight. */
export function entranceOf(typeLine: string | undefined): Entrance {
  const type = typeLine ?? "";
  if (/\bPlaneswalker\b/.test(type)) return "descend";
  if (/\bCreature\b/.test(type)) return "slam";
  if (/\bLand\b/.test(type)) return "drop";
  return /\bEnchantment\b/.test(type) ? "drift" : "slam";
}

/** The 3D board's beats, `speed` times faster in the fast test mode. */
export function beatsAt(speed: number): Beats {
  if (speed === Number.POSITIVE_INFINITY) return AT_ONCE;
  return {
    strike: ACTS.strike / speed,
    landing(card) {
      const weight = weightOf(card);
      const time = { slam: 0.4 + 0.22 * weight, drift: 0.62, descend: 0.7, drop: 0.3 }[entranceOf(card?.typeLine)];
      return time / speed;
    },
  };
}

/** How long an update's visible effects wait: fighters must reach each other before their damage shows. */
export function leadOf(events: readonly GameEvent[], beats: Beats): number {
  return events.some((e) => e.type === "damage" && e.combat) ? beats.strike : 0;
}
