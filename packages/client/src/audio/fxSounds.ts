/**
 * The sounds of the 3D board (PLAN-AC): read from the very list of effects it plays (`board3d/fxmap.ts`), so what is heard
 * has the matter, the strength, the length, the moment and the side of what is seen. What no picture shows (a shuffle, the
 * end of the game…) still comes from the events (`eventSounds.ts`). Pure and tested.
 */
import { ACTS } from "../board/beats";
import type { Fx3d, Spot } from "../board3d/fxmap";
import { type Cue, soundsFor } from "./eventSounds";
import type { Shape } from "./scenes";
import type { SoundKey } from "./sounds";

export interface Ear {
  /** The viewer. */
  me: string;
  /** Where a place is heard, from -1 (left) to 1 (right). */
  side(spot: Spot): number;
  /** 1 normally, more in the fast test mode. */
  speed: number;
}

/** At most this many of the same sound for one update, each softer than the one before: a storm stays a storm. */
const MOST: Partial<Record<SoundKey, number>> = {
  burn: 6,
  blow: 6,
  blast: 5,
  stomp: 6,
  mana: 6,
  condense: 5,
  token: 5,
  lunge: 4,
  draw: 4,
  shatter: 2,
};
const OTHERS = 3;
const SOFTER = 0.86;
/** What happens on a rival's side, when it is not a blow. */
const FAR = 0.55;

/** Full strength: seven damage, eight life, five counters. */
const share = (amount: number | undefined, full: number) => Math.min(1, (amount ?? 1) / full);

export function fxSounds(fx: readonly Fx3d[], ear: Ear): Cue[] {
  const cues: Cue[] = [];
  const played = new Map<SoundKey, number>();
  const play = (key: SoundKey, delay: number, shape: Shape = {}, gain = 1) => {
    const rank = played.get(key) ?? 0;
    played.set(key, rank + 1);
    if (rank < (MOST[key] ?? OTHERS)) cues.push({ key, delay, gain: gain * SOFTER ** rank, shape: { rank, ...shape } });
  };
  const wait = (seconds: number) => seconds / ear.speed;
  // Those who strike with their body: their damage is a blow, any other a spell's.
  const fighters = new Set(fx.flatMap((f) => (f.kind === "strike" && f.uid ? [f.uid] : [])));

  for (const f of fx) {
    const color = f.colors?.[0] ?? "C";
    const place: Spot = { ...(f.uid ? { uid: f.uid } : {}), ...(f.player ? { player: f.player } : {}) };
    const side = ear.side(f.uid || f.player ? place : (f.from ?? place));
    const { delay } = f;
    const power = f.power ?? 0.3;
    const here: Shape = { color, power, side };
    const time = f.time ?? 0;
    switch (f.kind) {
      case "rune":
        if (f.rune === "spell") {
          const colors = f.colors ?? [];
          play("cast", delay, { side });
          play(colors.length > 1 ? "castM" : (`cast${color}` as SoundKey), delay, { side }, 0.8 + 0.4 * power);
          play("invoke", delay, { ...here, ...(f.to ? { to: ear.side(f.to), time: wait(0.8) } : {}) });
        } else if (f.rune === "ability") play("ability", delay, { side });
        else {
          const lands = delay + time;
          play("arrive", delay, { ...here, time });
          play(f.how === "drift" ? "alight" : f.how === "descend" ? "descend" : "landing", lands, here);
          play("resolve", lands, { side }, 0.6 + 0.6 * power);
        }
        break;
      case "dust": // (A land put down makes no wind.)
        play("land", delay + time, { side });
        play("settle", delay + time, here);
        break;
      case "spawn": {
        const shapes = wait(ACTS.condense * 0.92);
        play("condense", delay, { ...here, time: shapes });
        play("token", delay + shapes, { side }, 0.8);
        break;
      }
      case "strike":
        play("lunge", delay, {
          ...here,
          power: share(f.amount, 7),
          time: wait(ACTS.strike),
          ...(f.to ? { to: ear.side(f.to) } : {}),
        });
        break;
      case "burst":
        play(f.from?.uid && fighters.has(f.from.uid) ? "blow" : "blast", delay, { ...here, power: share(f.amount, 7) });
        break;
      case "wound":
        play(f.player === ear.me ? "hurt" : "wound", delay, { ...here, power: share(f.amount, 7) });
        break;
      case "heal":
        play("mend", delay, { side, power: share(f.amount, 8) }, f.player === ear.me ? 1 : FAR);
        break;
      case "embers":
        play("burn", delay, { ...here, time: wait(ACTS.burn) });
        break;
      case "depart": {
        const goes = wait(ACTS.leave);
        const how = f.how === "exile" || f.how === "phase" ? f.how : "bounce";
        play(how, delay, { ...here, time: goes });
        if (how === "bounce") play("draw", delay + goes * 0.6, { side }, 0.7);
        break;
      }
      case "clash": {
        const other = f.to ? ear.side(f.to) : side;
        play("block", delay + wait(ACTS.guard), { side: (side + other) / 2 });
        break;
      }
      case "charge":
        // One horn for the whole attack, then each on its feet.
        if (!played.has("attack")) play("attack", delay);
        play("stomp", delay + wait(ACTS.rear), here);
        break;
      case "sparkle":
      case "wither":
        play(f.kind === "sparkle" ? "grow" : "wither", delay, { side, power: share(f.amount, 5) });
        break;
      case "flip":
        play("flip", delay, { ...here, time: wait(ACTS.turn * 0.45) });
        play("land", delay + wait(ACTS.turn), { side }, 0.8);
        break;
      case "bind":
        play("bind", delay, { ...here, time: wait(ACTS.bind), ...(f.to ? { to: ear.side(f.to) } : {}) });
        play("attach", delay + wait(ACTS.bind), { side: f.to ? ear.side(f.to) : side }, 0.7);
        break;
      case "gather":
        play("gather", delay, { ...here, side: ear.side(f.from ?? place), time });
        break;
      case "bolt":
        play("flight", delay, { ...here, side: ear.side(f.from ?? place), ...(f.to ? { to: ear.side(f.to) } : {}), time });
        break;
      case "nova":
        play("blast", delay, { ...here, side: ear.side(f.from ?? place), power: Math.max(0.4, power) });
        break;
      case "shatter":
        play("shatter", delay, { ...here, side: ear.side(f.from ?? place) });
        break;
      case "flow":
        flow(f, color);
        break;
      case "taint":
        play("poison", delay, { side });
        break;
      case "crown":
        play("crown", delay, { side });
        break;
      case "sweep":
        if (f.player === ear.me) play("turn", delay);
        play("breeze", delay, { side: -0.7, to: 0.7, time: wait(ACTS.sweep) });
        break;
      case "finale":
        if (f.player === ear.me) play("finale", delay);
        break;
    }
  }
  return cues;

  /** A thread of light: mana leaves a land, a card its library, a hand. */
  function flow(f: Fx3d, color: string): void {
    const from = f.from ?? {};
    const side = ear.side(from);
    if (from.uid) {
      if (!played.has("tap")) play("tap", f.delay, { side });
      // (Lands tapped together: one drop after the other, once the cards have turned.)
      play("mana", f.delay + wait(0.04 + 0.05 * (played.get("mana") ?? 0)), { color, side });
      return;
    }
    // A card slides: drawn, thrown away, or gone from a library.
    const mine = from.player === ear.me;
    const drawn = from.pile === "library" && !f.to?.pile;
    play("draw", f.delay + wait(0.09 * (played.get("draw") ?? 0)), { side }, (mine ? 1 : FAR) * (drawn ? 1 : 0.7));
  }
}

/** What the events say and no picture shows. */
const UNSEEN: ReadonlySet<SoundKey> = new Set(["shuffle", "command", "win", "lose"]);

/** All the sounds of an update on the 3D board: its effects', and those of what it does not show. */
export function boardSounds(fx: readonly Fx3d[], ear: Ear, ...update: Parameters<typeof soundsFor>): Cue[] {
  const shown = fxSounds(fx, ear);
  const keys = new Set(shown.map((c) => c.key));
  // (An emblem's ability, a spell that was not on the stack: nothing on the table for them.)
  const missing = (key: SoundKey) => (key === "ability" && !keys.has("ability")) || (key === "counter" && !keys.has("shatter"));
  return [...soundsFor(...update).filter((c) => UNSEEN.has(c.key) || missing(c.key)), ...shown];
}
