/**
 * Engine events → effects of the 3D board (PLAN-W W7, PLAN-AC): which effect, on which card (by uid: its mesh) or player
 * (their seat), from where, and when. Pure and tested; the timing follows `soundsFor` and `playEffects` (one step of
 * 0.22 s per visible effect, 2.2 s at most, the beats of `beats.ts`), so sound, numbers and pictures land together.
 */
import type { CardFace, GameEvent, GameView, ObjectView, StackItemView } from "@mtgx/engine";
import { AT_ONCE, type Beats, type Entrance, entranceOf, leadOf, MAX_DELAY, STEP, weightOf } from "../board/beats";

export type Fx3dKind =
  /** A blow lands on a permanent: sparks and splinters of its magic, the card reels. */
  | "burst"
  /** A fighter lunges at what it strikes (its blow lands `beats.strike` later). */
  | "strike"
  /** A player loses life: the blow lands on their edge of the table. */
  | "wound"
  /** Motes rising from a player's side: life gained. */
  | "heal"
  /** A permanent dies: its card burns away where it lay. */
  | "embers"
  /** A permanent is taken away: exiled in light, returned to a hand, phased out. */
  | "depart"
  /**
   * A circle of runes in the colors of the magic, with its own light: a spell cast (on its caster's side), a permanent
   * entering the battlefield (it flies in and lands), an ability (smaller, under its source).
   */
  | "rune"
  /** A token takes shape. */
  | "spawn"
  /** A land lands. */
  | "dust"
  /** A blocker throws itself in its attacker's way. */
  | "clash"
  /** An attacker rears up as it is declared. */
  | "charge"
  /** Good counters put on a permanent, or bad ones. */
  | "sparkle"
  | "wither"
  /** A permanent turns over: transformed, turned face up. */
  | "flip"
  /** An Equipment or an Aura takes hold of a permanent. */
  | "bind"
  /** The magic gathers around a spell or an ability about to resolve, then flies to each target, or bursts out. */
  | "gather"
  | "bolt"
  | "nova"
  /** A spell countered, or whose targets are gone: it breaks. */
  | "shatter"
  /** A thread of light from one place to another: mana to a spell, a card drawn, one thrown away. */
  | "flow"
  /** Poison or radiation on a player; a crown. */
  | "taint"
  | "crown"
  /** A light sweeps the table: a turn begins. */
  | "sweep"
  /** The game is over: its winner's side shines. */
  | "finale";

/** A place on the table: a card, a player's edge, a spell on the stack, a player's pile. */
export interface Spot {
  uid?: string;
  player?: string;
  stack?: string;
  pile?: "library" | "graveyard" | "exile";
}

export interface Fx3d {
  kind: Fx3dKind;
  /** The card it happens on (its mesh), or the player (their seat). */
  uid?: string;
  player?: string;
  /** Colors as mana letters (W, U, B, R, G, C). */
  colors?: string[];
  /** Damage, life or counters: the effect grows with it. */
  amount?: number;
  /** How strong the magic is, or how heavy the card, from 0 to 1. */
  power?: number;
  /** A rune: "spell" (on the caster's side), "summon" (under the permanent), "ability" (small, under its source). */
  rune?: "spell" | "summon" | "ability";
  from?: Spot;
  to?: Spot;
  /** How a permanent comes to the table, or leaves it. */
  how?: Entrance | "exile" | "bounce" | "phase";
  /** Seconds it takes: a card to land, a bolt to fly, the magic to gather. */
  time?: number;
  /** Seconds after the update. */
  delay: number;
}

/** An effect of a card that comes to the table: it is there a picture or two after its update. */
export const comes = (fx: Fx3d) => fx.kind === "dust" || fx.kind === "spawn" || fx.rune === "summon";

/** At most this many of the same effect for one update (a storm of tokens, a wide attack): the rest goes unseen. */
const MOST: Partial<Record<Fx3dKind, number>> = { spawn: 8, flow: 10, charge: 16, bolt: 6, sparkle: 12, wither: 12 };

/** How long a spell's magic flies to its target (s): it lands as the update shows. */
export const FLIGHT = 0.36;

/** The colors of a mana cost ("{2}{G}{U}" → G, U), colorless when it has none. */
export function costColors(cost: string | undefined): string[] {
  const colors = [...new Set([...(cost ?? "").matchAll(/[WUBRG]/g)].map((m) => m[0]))];
  return colors.length ? colors : ["C"];
}

const BASIC: Record<string, string> = { Plains: "W", Island: "U", Swamp: "B", Mountain: "R", Forest: "G" };

/** The colors a land gives: its basic types, else the mana its text adds. */
export function landColors(o: Pick<ObjectView, "subtypes" | "text">): string[] {
  const types = (o.subtypes ?? []).flatMap((s) => BASIC[s] ?? []);
  if (types.length) return [...new Set(types)];
  const adds = [...(o.text ?? "").matchAll(/\bAdd ([^.]*)/g)].map((m) => m[1] ?? "").join(" ");
  return costColors(adds);
}

const objectColors = (o: Pick<ObjectView, "colors">) => (o.colors.length ? [...o.colors] : ["C"]);

const PERMANENT = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle|Land)\b/;
const lasting = (typeLine: string) => PERMANENT.test(typeLine) && !/\b(Instant|Sorcery)\b/.test(typeLine);

/** Counters that weigh on a permanent. */
const BAD = /^-|stun|bounty|finality|doom|blight|slumber/i;

export function fxFor(
  events: GameEvent[],
  view: GameView,
  prev: GameView | null,
  faces: Record<string, CardFace>,
  beats: Beats = AT_ONCE,
): Fx3d[] {
  const fx: Fx3d[] = [];
  const counts = new Map<Fx3dKind, number>();
  const push = (f: Fx3d) => {
    const n = (counts.get(f.kind) ?? 0) + 1;
    counts.set(f.kind, n);
    if (n <= (MOST[f.kind] ?? Number.POSITIVE_INFINITY)) fx.push(f);
  };
  let step = 0;
  const lead = leadOf(events, beats);
  const at = () => lead + Math.min(step * STEP, MAX_DELAY);
  // A card by its id, before or after the update (a dying creature is only in the previous view).
  const before = new Map((prev?.battlefield ?? []).map((o) => [o.id, o]));
  const objects = new Map(before);
  for (const o of view.battlefield) objects.set(o.id, o);
  const uidOf = (id: string | undefined) => (id ? objects.get(id)?.uid : undefined);
  const stackItem = (id: string) => prev?.stack?.find((i) => i.id === id) ?? view.stack?.find((i) => i.id === id);

  // The magic at work: the spell or the ability that has just resolved gives its colors to what it does.
  let magic: { colors: string[]; defId: string; from?: Spot } | null = null;

  // Fighters: who dealt this combat damage (the event only names the card). One lunge each.
  const lunged = new Set<string>();
  const fighter = (defId: string, target: ObjectView | undefined): ObjectView | undefined => {
    const all = [...before.values()].filter((o) => o.defId === defId);
    if (target?.attacking) return all.find((o) => o.blocking === target.id);
    if (target?.blocking) return all.find((o) => o.attacking && o.id === target.blocking) ?? all.find((o) => o.attacking);
    const attacking = all.filter((o) => o.attacking);
    return attacking.find((o) => !lunged.has(o.uid)) ?? attacking[0];
  };
  const lunge = (o: ObjectView, to: Spot, amount: number) => {
    if (lunged.has(o.uid)) return;
    lunged.add(o.uid);
    push({ kind: "strike", uid: o.uid, to, amount, colors: objectColors(o), delay: at() - beats.strike });
  };
  /** Where damage comes from, when no fighter deals it: the magic at work, else a permanent of that card. */
  const source = (defId: string): { colors: string[]; from?: Spot } => {
    if (magic?.defId === defId) return magic;
    const o = [...before.values()].find((x) => x.defId === defId);
    if (o) return { colors: objectColors(o), from: { uid: o.uid } };
    return { colors: costColors(faces[defId]?.manaCost) };
  };
  // Damage to a player shows with the loss of life that follows it.
  const blows = new Map<string, { fighter?: ObjectView; amount: number; colors: string[]; from?: Spot }[]>();
  const wound = (player: string, amount: number) => {
    const dealt = blows.get(player) ?? [];
    blows.delete(player);
    for (const b of dealt) if (b.fighter) lunge(b.fighter, { player }, b.amount);
    const first = dealt[0];
    const from = first?.fighter ? { uid: first.fighter.uid } : (first?.from ?? magic?.from);
    push({
      kind: "wound",
      player,
      amount,
      colors: first?.colors ?? magic?.colors ?? ["B"],
      ...(from ? { from } : {}),
      delay: at(),
    });
  };

  // A permanent entering, once: as its spell resolves, or with the rest at the end.
  const played = new Set(events.flatMap((e) => (e.type === "playLand" ? [e.objectId] : [])));
  const entered = new Set<string>();
  const origin = new Map<string, Spot>();
  for (const e of events)
    if (
      e.type === "moved" &&
      e.to === "battlefield" &&
      e.objectId &&
      (e.from === "graveyard" || e.from === "library" || e.from === "exile")
    )
      origin.set(e.objectId, { player: e.owner, pile: e.from });
  const enter = (o: ObjectView) => {
    if (entered.has(o.id) || before.has(o.id) || o.isToken || played.has(o.id)) return;
    entered.add(o.id);
    const from = origin.get(o.id);
    const land = o.types.includes("Land");
    push({
      kind: land ? "dust" : "rune",
      ...(land ? {} : { rune: "summon" as const }),
      uid: o.uid,
      player: o.controller,
      colors: land ? landColors(o) : objectColors(o),
      power: weightOf(o),
      how: entranceOf(o.typeLine),
      time: beats.landing(o),
      ...(from ? { from } : {}),
      delay: at(),
    });
  };
  const casts = new Map<string, Spot>();

  for (const e of events) {
    switch (e.type) {
      case "resolve": {
        const item = stackItem(e.stackId);
        const o = item?.kind === "ability" ? objects.get(item.sourceId) : undefined;
        const colors = o ? objectColors(o) : costColors(item?.manaCost ?? faces[e.defId]?.manaCost);
        magic = { colors, defId: e.defId, ...(item ? { from: o ? { uid: o.uid } : { stack: item.uid } } : {}) };
        const permanent = item?.kind === "spell" ? view.battlefield.find((x) => x.uid === item.uid) : undefined;
        if (permanent && prev) enter(permanent);
        break;
      }
      case "countered":
      case "fizzle": {
        const item = stackItem(e.stackId);
        const colors = costColors(item?.manaCost ?? faces[e.defId]?.manaCost);
        if (item) push({ kind: "shatter", from: { stack: item.uid }, player: item.controller, colors, delay: at() });
        break;
      }
      case "damage": {
        if (e.amount <= 0) break;
        const target = e.targetDefId ? objects.get(e.target) : undefined;
        const by = e.combat ? fighter(e.sourceDefId, target) : undefined;
        const what = by ? { colors: objectColors(by), from: { uid: by.uid } } : source(e.sourceDefId);
        if (!e.targetDefId) {
          const list = blows.get(e.target) ?? [];
          list.push({
            amount: e.amount,
            colors: what.colors,
            ...(by ? { fighter: by } : {}),
            ...(what.from ? { from: what.from } : {}),
          });
          blows.set(e.target, list);
          break;
        }
        if (!target) break;
        if (by) lunge(by, { uid: target.uid }, e.amount);
        push({
          kind: "burst",
          uid: target.uid,
          amount: e.amount,
          colors: what.colors,
          ...(what.from ? { from: what.from } : {}),
          delay: at(),
        });
        step++;
        break;
      }
      case "life":
        if (e.delta > 0) push({ kind: "heal", player: e.player, amount: e.delta, delay: at() });
        else if (e.delta < 0) wound(e.player, -e.delta);
        step++;
        break;
      case "dies": {
        const o = objects.get(e.objectId);
        if (!o) break;
        push({ kind: "embers", uid: o.uid, player: o.owner, colors: magic?.colors ?? ["R"], power: weightOf(o), delay: at() });
        step++;
        break;
      }
      case "moved": {
        const uid = e.from === "battlefield" ? uidOf(e.objectId) : undefined;
        if (uid && e.to !== "battlefield" && e.to !== "graveyard") {
          const how = e.to === "exile" ? "exile" : e.to === "phasedOut" ? "phase" : "bounce";
          push({ kind: "depart", uid, player: e.owner, how, colors: magic?.colors ?? ["W"], delay: at() });
        } else if (e.from === "library" && (e.to === "graveyard" || e.to === "exile"))
          push({
            kind: "flow",
            from: { player: e.owner, pile: "library" },
            to: { player: e.owner, pile: e.to },
            colors: ["B"],
            delay: at(),
          });
        break;
      }
      case "cast":
      case "copy": {
        const item = stackItem(e.stackId);
        const colors = costColors(faces[e.defId]?.manaCost);
        const to = item ? { stack: item.uid } : undefined;
        if (to && e.type === "cast") casts.set(e.player, to);
        push({
          kind: "rune",
          rune: "spell",
          player: e.player,
          colors,
          power: weightOf(faces[e.defId]),
          ...(to ? { to } : {}),
          delay: at(),
        });
        break;
      }
      case "activate":
      case "trigger": {
        // Under the permanent the ability comes from (an emblem, a card elsewhere: nothing on the table).
        const id = stackItem(e.stackId)?.sourceId;
        const o = id ? objects.get(id) : undefined;
        if (!o) break;
        if (e.type === "activate") casts.set(e.player, { uid: o.uid });
        push({ kind: "rune", rune: "ability", uid: o.uid, colors: objectColors(o), delay: at() });
        break;
      }
      case "token": {
        const o = objects.get(e.objectId);
        if (o) push({ kind: "spawn", uid: o.uid, colors: objectColors(o), power: weightOf(o), delay: at() });
        break;
      }
      case "playLand": {
        const o = objects.get(e.objectId);
        if (!o) break;
        push({
          kind: "dust",
          uid: o.uid,
          player: e.player,
          colors: landColors(o),
          power: weightOf(o),
          how: "drop",
          time: beats.landing(o),
          delay: at(),
        });
        break;
      }
      case "attack":
        e.attackers.forEach((a, i) => {
          const o = objects.get(a.id);
          if (o)
            push({
              kind: "charge",
              uid: o.uid,
              colors: objectColors(o),
              power: weightOf(o),
              delay: at() + Math.min(i * 0.06, 0.5),
            });
        });
        break;
      case "block":
        for (const b of e.blocks) {
          const o = objects.get(b.blocker);
          const to = uidOf(b.attacker);
          if (o) push({ kind: "clash", uid: o.uid, colors: objectColors(o), ...(to ? { to: { uid: to } } : {}), delay: at() });
        }
        break;
      case "attach": {
        const o = objects.get(e.objectId);
        const to = uidOf(e.to);
        // (An Aura takes hold once it has landed.)
        const wait = o && !before.has(o.id) ? beats.landing(o) : 0;
        if (o && to) push({ kind: "bind", uid: o.uid, to: { uid: to }, colors: objectColors(o), delay: at() + wait });
        break;
      }
      case "transform":
      case "turnedFaceUp": {
        const o = objects.get(e.objectId);
        if (o && before.has(o.id)) push({ kind: "flip", uid: o.uid, colors: objectColors(o), delay: at() });
        break;
      }
      case "draw":
        push({ kind: "flow", from: { player: e.player, pile: "library" }, to: { player: e.player }, colors: ["C"], delay: at() });
        break;
      case "discard":
        push({
          kind: "flow",
          from: { player: e.player },
          to: { player: e.player, pile: "graveyard" },
          colors: ["B"],
          delay: at(),
        });
        break;
      case "poison":
      case "rad":
        if (e.amount > 0) push({ kind: "taint", player: e.player, amount: e.amount, colors: ["G", "B"], delay: at() });
        break;
      case "monarch":
        push({ kind: "crown", player: e.player, colors: ["W"], delay: at() });
        break;
      case "turnStart":
        push({ kind: "sweep", player: e.player, delay: 0 });
        break;
      case "gameOver":
        if (e.winner) push({ kind: "finale", player: e.winner, delay: at() });
        break;
    }
  }
  // Damage that took no life (poison in its place).
  for (const player of [...blows.keys()]) wound(player, blows.get(player)?.reduce((n, b) => n + b.amount, 0) ?? 1);

  if (prev) {
    // Lands tapped for mana (no event of their own): it flows to what it pays for, else it only shines.
    for (const o of view.battlefield) {
      const was = before.get(o.id);
      if (!was || was.tapped || !o.tapped || !o.types.includes("Land")) continue;
      const to = casts.get(o.controller);
      push({ kind: "flow", from: { uid: o.uid }, ...(to ? { to } : {}), colors: landColors(o), delay: 0 });
    }
    // The permanents that entered (a land played and a token have their own effect), then the counters gained (no event
    // of their own): what each permanent has more than in the previous view.
    for (const o of view.battlefield) enter(o);
    for (const o of view.battlefield) {
      const was = before.get(o.id);
      if (!was) continue;
      let good = 0;
      let bad = 0;
      for (const [k, n] of Object.entries(o.counters)) {
        const gained = Math.max(0, n - (was.counters[k] ?? 0));
        if (BAD.test(k)) bad += gained;
        else good += gained;
      }
      if (good > 0) push({ kind: "sparkle", uid: o.uid, amount: good, delay: at() });
      if (bad > 0) push({ kind: "wither", uid: o.uid, amount: bad, delay: at() });
    }
  }
  return fx;
}

/**
 * A spell or an ability shown as it resolves, `seconds` before its update: its magic gathers, then flies to its targets
 * so as to land with the update (a permanent only gathers: it comes itself).
 */
export function resolvingFx(item: StackItemView, view: GameView, seconds: number): Fx3d[] {
  if (seconds < 0.25) return [];
  const source = item.kind === "ability" ? view.battlefield.find((o) => o.id === item.sourceId) : undefined;
  const colors = source ? objectColors(source) : costColors(item.manaCost);
  const spell = item.kind === "spell";
  const power = weightOf(item) * (spell ? 1 : 0.45);
  const from: Spot = source ? { uid: source.uid } : { stack: item.uid, player: item.controller };
  const flight = Math.min(FLIGHT, seconds * 0.6);
  const leaves = seconds - flight;
  const fx: Fx3d[] = [{ kind: "gather", from, player: item.controller, colors, power, time: leaves, delay: 0 }];
  if (spell && lasting(item.typeLine)) return fx;
  const targets: Spot[] = [];
  for (const id of item.targets) {
    const o = view.battlefield.find((x) => x.id === id);
    const other = view.stack.find((x) => x.id === id);
    if (o) targets.push({ uid: o.uid });
    else if (view.players[id]) targets.push({ player: id });
    else if (other) targets.push({ stack: other.uid });
  }
  for (const to of targets.slice(0, MOST.bolt))
    fx.push({ kind: "bolt", from, to, player: item.controller, colors, power, time: flight, delay: leaves });
  if (!targets.length && spell) fx.push({ kind: "nova", from, player: item.controller, colors, power, delay: seconds - 0.12 });
  return fx;
}
