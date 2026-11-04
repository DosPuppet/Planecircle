/**
 * Fixtures of the native client's layout port (Planecircle_game, `src/Planecircle.Core/Layout`, C#): plays a few games
 * between AIs in this process (2, 3 and 4 players, Commander, and a duel started from a crowded sandbox), snapshots views
 * at varied points (crowded boards, tapped cards, token piles, Auras and Equipment, planeswalkers, cards exiled by a
 * permanent, combat), and writes for each the inputs and the outputs of the client's pure layout functions
 * (`board/layout.ts`, `board3d/placement.ts`, `board3d/seats.ts`, `board3d/model.ts`, `board3d/motion.ts`). The C#
 * tests run the port on the same inputs and compare. Deterministic: fixed seeds, AIs without a time budget.
 *
 * Usage: npx tsx tools/native-layout-fixtures.ts [out-dir]
 * (by default the game repository's fixture folder, seen from WSL; the `*.json` files there are replaced)
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { aiAgent } from "@mtgx/ai";
import { buildGameDeck, card, deckById } from "@mtgx/cards";
import { TOKEN_SPECS } from "@mtgx/cards/tokens";
import {
  createGame,
  createObject,
  createTokens,
  decider,
  fallbackDecision,
  type GameState,
  type GameView,
  type ObjectView,
  projectView,
  RulesError,
  registerDef,
  submit,
} from "@mtgx/engine";
import {
  ATTACH_PEEK,
  battlefieldModel,
  CARD_RATIO,
  fanSpread,
  fitBattlefield,
  fitHand,
  GAP,
  HAND_MIN_STEP,
  HAND_STEP,
  handFan,
  LAND_SCALE,
  MIN_W,
  PERM_RATIO,
  SEPARATOR,
  type Slot,
  slotUnits,
  splitLines,
  TAP_DEG,
  TAP_W,
  TOKEN_GROUP_MIN,
  TOKEN_OFFSET,
  TOKEN_SHADOWS,
  tokenKey,
  WALKER_MIN_PEEK,
  walkerStep,
} from "../packages/client/src/board/layout";
import { type CardNode, PILE_MAX, PILE_STEP, pileNodes, STACK_STEP, tableNodes } from "../packages/client/src/board3d/model";
import { Springs, STIFFNESS, stepSpring } from "../packages/client/src/board3d/motion";
import { ADVANCE, PAD_X, PAD_Y, type Placed, placeBattlefield } from "../packages/client/src/board3d/placement";
import type { CardPose } from "../packages/client/src/board3d/project";
import { PX, seatTable, type Table, tableBounds } from "../packages/client/src/board3d/seats";

const OUT = process.argv[2] ?? "/mnt/c/Planecircle_game/src/Planecircle.Core.Tests/Fixtures/layout";

// ---------------------------------------------------------------------------------------------------------------------
// Games

/** A moment worth a snapshot. */
type Trigger = "setup" | "tokens" | "attach" | "deep" | "walker" | "exiled" | "combat" | "crowded" | "end";

interface GameSpec {
  name: string;
  seed: number;
  decks: string[];
  commander?: boolean;
  /** The game stops after this turn (or when it is over). */
  maxTurns: number;
  /** The moments to snapshot, each once (the first time it happens; "crowded": the most permanents after turn 4). */
  triggers: Trigger[];
  /** Permanents put onto the battlefield before the first decision (as the client's dev sandbox does). */
  sandbox?: (s: GameState) => void;
}

/** Puts a permanent onto the battlefield, without summoning sickness (localGame.ts, `applySandbox`). */
function put(s: GameState, player: string, name: string, over: { tapped?: boolean; attachTo?: string } = {}) {
  const def = card(name);
  registerDef(s, def);
  const o = createObject(s, def.id, player, "battlefield");
  o.controlledSince = 0;
  if (def.loyalty) o.counters.loyalty = def.loyalty;
  if (over.tapped) o.tapped = true;
  if (over.attachTo) o.attachedTo = over.attachTo;
  return o;
}

function tokens(s: GameState, player: string, name: string, n: number, tapped = 0): string[] {
  const spec = TOKEN_SPECS[name];
  if (!spec) throw new Error(`Unknown token: ${name}`);
  const ids = createTokens(s, player, spec, n);
  ids.forEach((id, i) => {
    const o = s.objects[id];
    if (!o) return;
    o.controlledSince = 0;
    if (i < tapped) o.tapped = true;
  });
  return ids;
}

/** A crowded duel: token piles (some tapped), Auras and Equipment (on a token too), tapped planeswalker, linked exile. */
function crowdedSandbox(s: GameState): void {
  const angel = put(s, "p1", "Serra Angel");
  put(s, "p1", "Swiftfoot Boots", { attachTo: angel.id });
  for (let i = 0; i < 3; i++) put(s, "p1", "Llanowar Elves", { tapped: i === 0 });
  const rabbits = tokens(s, "p1", "Rabbit", 12, 4);
  tokens(s, "p1", "Goblin", 5);
  tokens(s, "p1", "Treasure", 4);
  put(s, "p1", "Quick-Draw Katana", { attachTo: rabbits[6] });
  put(s, "p1", "Ajani, Caller of the Pride");
  put(s, "p1", "Kaito, Cunning Infiltrator", { tapped: true });
  put(s, "p1", "Omniscience");
  put(s, "p1", "Fishing Pole");
  for (let i = 0; i < 5; i++) put(s, "p1", "Forest", { tapped: i < 2 });
  for (let i = 0; i < 3; i++) put(s, "p1", "Plains", { tapped: i < 1 });
  const scourge = put(s, "p2", "Brazen Scourge");
  put(s, "p2", "Brazen Scourge", { tapped: true });
  put(s, "p1", "Pacifism", { attachTo: scourge.id });
  const lions = put(s, "p2", "Savannah Lions");
  put(s, "p2", "Savannah Lions");
  // Sheltered by Ghosts: the card it exiled lies under its host (layout.ts, `battlefieldModel`).
  const shelter = put(s, "p2", "Sheltered by Ghosts", { attachTo: lions.id });
  const exiledElf = createObject(s, card("Llanowar Elves").id, "p1", "exile");
  shelter.linked = [exiledElf.id];
  // Banishing Light: a card exiled under a permanent that is not attached.
  const light = put(s, "p1", "Banishing Light");
  const exiledLions = createObject(s, card("Savannah Lions").id, "p2", "exile");
  light.linked = [exiledLions.id];
  put(s, "p2", "Vivien Reid");
  put(s, "p2", "Liliana, Dreadhorde General");
  put(s, "p2", "Banner of Kinship");
  tokens(s, "p2", "Soldier", 6);
  tokens(s, "p2", "Food", 4, 1);
  for (let i = 0; i < 4; i++) put(s, "p2", "Mountain", { tapped: i === 3 });
}

const GAMES: GameSpec[] = [
  {
    name: "duel",
    seed: 101,
    decks: ["fin-cloud", "meta-jund-sacrifice"],
    maxTurns: 18,
    triggers: ["tokens", "deep", "combat", "crowded"],
  },
  {
    name: "duel-walkers",
    seed: 202,
    decks: ["meta-dimir-midrange", "meta-mono-green-landfall"],
    maxTurns: 18,
    triggers: ["walker", "crowded"],
  },
  { name: "duel-exile", seed: 111, decks: ["fin-cloud", "welcome-white"], maxTurns: 20, triggers: ["exiled", "crowded"] },
  {
    name: "three",
    seed: 303,
    decks: ["welcome-white", "meta-4c-control", "fin-sephiroth"],
    maxTurns: 24,
    triggers: ["exiled", "crowded", "end"],
  },
  {
    name: "four",
    seed: 404,
    decks: ["welcome-green", "fin-cloud", "meta-jund-sacrifice", "welcome-white"],
    maxTurns: 32,
    triggers: ["attach", "combat", "crowded"],
  },
  {
    name: "commander",
    seed: 505,
    decks: ["cmd-vision", "cmd-multiverse-reforged", "cmd-edgar-markov", "cmd-tevesh-jeska"],
    commander: true,
    maxTurns: 40,
    triggers: ["tokens", "walker", "combat", "crowded"],
  },
  {
    name: "commander-duel",
    seed: 606,
    decks: ["cmd-vision", "cmd-dark-leo"],
    commander: true,
    maxTurns: 24,
    triggers: ["deep", "crowded"],
  },
  {
    name: "sandbox",
    seed: 707,
    decks: ["welcome-green", "welcome-white"],
    maxTurns: 8,
    triggers: ["setup", "combat", "end"],
    sandbox: crowdedSandbox,
  },
];

/** Plays a game between AIs (`playGame` of @mtgx/ai, with the host's fallback), calling `onDecision` after each one. */
function play(g: GameSpec, onDecision: (s: GameState, i: number) => void): GameState {
  const ids = g.decks.map((_, i) => `p${i + 1}`);
  const decks = g.decks.map((id) => buildGameDeck(deckById(id)));
  let { state } = createGame({
    seed: g.seed,
    players: ids.map((id, i) => ({ id, name: `AI ${i + 1}`, deck: decks[i]?.deck ?? [], commanders: decks[i]?.commanders })),
    ...(g.commander ? { variant: "commander" as const } : {}),
  });
  g.sandbox?.(state);
  const agents = Object.fromEntries(ids.map((id, i) => [id, aiAgent("medium", { seed: g.seed + i + 1, players: ids.length })]));
  for (let i = 0; i < 20000 && state.pending && !state.over; i++) {
    if (state.turn.number > g.maxTurns) break;
    const p = state.pending;
    const actor = decider(state) ?? p.player;
    const agent = agents[actor];
    let d = agent && actor === p.player ? agent(state, p.player) : fallbackDecision(state, p);
    try {
      state = submit(state, actor, d).state;
    } catch (e) {
      if (!(e instanceof RulesError)) throw e;
      d = fallbackDecision(state, p);
      state = submit(state, actor, d).state;
    }
    onDecision(state, i);
  }
  return state;
}

// ---------------------------------------------------------------------------------------------------------------------
// Views, trimmed to what the layout reads (still a valid GameView for the generated C# types)

const OBJ_KEYS = [
  "id",
  "uid",
  "defId",
  "name",
  "owner",
  "controller",
  "zone",
  "types",
  "tapped",
  "damage",
  "counters",
  "power",
  "toughness",
  "keywords",
  "sick",
  "attacking",
  "blocking",
  "attachedTo",
  "chosen",
  "isToken",
] as const;
/** The fields of `chosen` in the order of the C# type (the token key serializes them in this order). */
const CHOSEN_KEYS = ["creatureType", "color", "mode", "number", "manaType"] as const;

function trimObj(o: ObjectView, keys: readonly (keyof ObjectView)[] = OBJ_KEYS): ObjectView {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const v = o[k];
    if (v === undefined) continue;
    if (k === "chosen" && o.chosen) {
      const c: Record<string, unknown> = {};
      for (const ck of CHOSEN_KEYS) if (o.chosen[ck] != null) c[ck] = o.chosen[ck];
      out[k] = c;
    } else out[k] = v;
  }
  return out as unknown as ObjectView;
}

const PILE_KEYS = ["id", "uid", "defId", "name", "owner", "zone", "types"] as const;

function trimView(v: GameView): GameView {
  const players = Object.fromEntries(
    Object.entries(v.players).map(([id, p]) => [
      id,
      { id: p.id, name: p.name, libraryCount: p.libraryCount, graveyard: p.graveyard.map((o) => trimObj(o, PILE_KEYS)) },
    ]),
  );
  const view = {
    viewer: v.viewer,
    opponents: v.opponents,
    players,
    battlefield: v.battlefield.map((o) => trimObj(o)),
    exile: v.exile.map((o) => trimObj(o)),
    exiledWith: v.exiledWith,
  };
  // The functions run on exactly what the C# side reads.
  return JSON.parse(JSON.stringify(view)) as GameView;
}

// ---------------------------------------------------------------------------------------------------------------------
// Snapshot features

const isWalker = (o: ObjectView) => o.types.includes("Planeswalker") || o.types.includes("Battle");

function largestTokenGroup(v: GameView): number {
  const groups = new Map<string, number>();
  for (const o of v.battlefield) if (o.isToken) groups.set(tokenKey(o), (groups.get(tokenKey(o)) ?? 0) + 1);
  return Math.max(0, ...groups.values());
}

function fired(t: Trigger, v: GameView, i: number): boolean {
  switch (t) {
    case "setup":
      return i === 0;
    case "tokens":
      return largestTokenGroup(v) >= TOKEN_GROUP_MIN;
    case "attach":
      return v.battlefield.some((o) => o.attachedTo && v.battlefield.some((h) => h.id === o.attachedTo));
    case "deep":
      return [v.viewer, ...v.opponents].some((p) => battlefieldModel(v, p, () => "").depth >= 2);
    case "walker":
      return v.battlefield.some(isWalker);
    case "exiled":
      return Object.keys(v.exiledWith ?? {}).length > 0;
    case "combat":
      return v.battlefield.filter((o) => o.attacking).length >= 3;
    default:
      return false;
  }
}

interface Snapshot {
  name: string;
  game: string;
  trigger: Trigger;
  decision: number;
  turn: number;
  step: string;
  view: GameView;
}

function snapshots(g: GameSpec, gameIndex: number): Snapshot[] {
  const ids = g.decks.map((_, i) => `p${i + 1}`);
  // Each moment seen by another seat: the viewer's battlefield ("mine") is not always the same player's.
  const viewerOf = (t: Trigger) => ids[(g.triggers.indexOf(t) + gameIndex) % ids.length] as string;
  const out: Snapshot[] = [];
  const done = new Set<Trigger>();
  const taken = new Set<number>();
  let crowded: Snapshot | null = null;
  let most = 0;
  const take = (s: GameState, t: Trigger, i: number): Snapshot => ({
    name: `${g.name}-${t}`,
    game: g.name,
    trigger: t,
    decision: i,
    turn: s.turn.number,
    step: s.turn.step,
    view: trimView(projectView(s, viewerOf(t))),
  });
  const end = play(g, (s, i) => {
    const v = projectView(s, "p1");
    for (const t of g.triggers) {
      if (done.has(t) || t === "crowded" || t === "end" || !fired(t, v, i)) continue;
      done.add(t);
      if (taken.has(i)) continue;
      taken.add(i);
      out.push(take(s, t, i));
    }
    if (g.triggers.includes("crowded") && s.turn.number > 4 && v.battlefield.length > most) {
      most = v.battlefield.length;
      crowded = take(s, "crowded", i);
    }
  });
  if (crowded) out.push(crowded);
  if (g.triggers.includes("end")) out.push(take(end, "end", -1));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Layout outputs

/** Table sizes: the DOM HUD's insets as the board measures them, and the depth `frameSeats` gives (camera.ts). */
const CASES = [
  { viewport: { w: 1600, h: 900 }, insets: { top: 70, center: 64, bottom: 150 }, depth: 1 },
  { viewport: { w: 1920, h: 1080 }, insets: { top: 76, center: 70, bottom: 170 }, depth: 1.35 },
  { viewport: { w: 1024, h: 640 }, insets: { top: 56, center: 52, bottom: 120 }, depth: 1.15 },
  // Portrait: narrow and deep battlefields, rows on 3 or 4 lines.
  { viewport: { w: 720, h: 1280 }, insets: { top: 60, center: 56, bottom: 160 }, depth: 1 },
  // A tiny window: the cards hit the MIN_W floor and wrap onto several lines.
  { viewport: { w: 640, h: 360 }, insets: { top: 40, center: 30, bottom: 80 }, depth: 1 },
];

/** Zones laid out directly by `placeBattlefield`, the orientation of the table flipped. */
const ZONES = [
  { w: 900, h: 280, flip: true },
  { w: 430, h: 330, flip: false },
  { w: 320, h: 640, flip: false },
];

const slotOut = (s: Slot) => ({ kind: s.kind, ids: s.objs.map((o) => o.id), ...(s.block ? { block: s.block } : {}) });

const placedOut = (p: Placed) => ({
  id: p.id,
  uid: p.uid,
  x: p.x,
  y: p.y,
  w: p.w,
  h: p.h,
  rot: p.rot,
  layer: p.layer,
  kind: p.kind,
  ...(p.pile ? { pile: p.pile } : {}),
});

const nodeOut = (n: CardNode) => ({
  uid: n.uid,
  id: n.id,
  defId: n.obj.defId,
  player: n.player,
  mine: n.mine,
  pose: n.pose,
  px: n.px,
  layer: n.layer,
  kind: n.kind,
  ...(n.pile ? { pile: n.pile } : {}),
  ...(n.count !== undefined ? { count: n.count } : {}),
});

const tableOut = (t: Table) => ({
  w: t.w,
  h: t.h,
  center: t.center,
  seats: t.seats.map((s) => ({ player: s.player, mine: s.mine, zone: s.zone, piles: s.piles })),
});

/**
 * Interface state of the snapshot: a glow that splits the first token pile (its first token), one shared by a whole
 * pile (which stays together), and an attacker chosen in the interface when no creature attacks yet.
 */
function uiState(v: GameView): { uiKeys: Record<string, string>; attackers: string[] } {
  const uiKeys: Record<string, string> = {};
  const groups = new Map<string, ObjectView[]>();
  for (const o of v.battlefield) {
    if (!o.isToken) continue;
    const k = tokenKey(o);
    groups.set(k, [...(groups.get(k) ?? []), o]);
  }
  const piles = [...groups.values()].filter((g) => g.length >= TOKEN_GROUP_MIN);
  const first = piles[0]?.[0];
  if (first) uiKeys[first.id] = "target||";
  for (const o of piles[1] ?? []) uiKeys[o.id] = "playable||";
  const mine = v.battlefield.filter((o) => o.controller === v.viewer && o.types.includes("Creature") && !o.tapped);
  const attackers = v.battlefield.some((o) => o.attacking) || !mine[0] ? [] : [mine[0].id];
  return { uiKeys, attackers };
}

function layoutOf(snap: Snapshot) {
  const v = snap.view;
  const players = [v.viewer, ...v.opponents];
  const { uiKeys, attackers } = uiState(v);
  const uiKey = (o: ObjectView) => uiKeys[o.id] ?? "";
  const attacking = (o: ObjectView) => o.attacking || attackers.includes(o.id);
  const models = players.map((player) => {
    const m = battlefieldModel(v, player, uiKey);
    const splits = (slots: Slot[]) => [1, 2, 3, 4].map((n) => splitLines(slots, n).map((l) => l.length));
    return {
      player,
      attachments: [...m.attachments].map(([host, objs]) => [host, objs.map((o) => o.id)]),
      exiled: [...m.exiled].map(([holder, objs]) => [holder, objs.map((o) => o.id)]),
      front: m.front.map(slotOut),
      back: m.back.map(slotOut),
      walkers: m.walkers.map(slotOut),
      depth: m.depth,
      signature: m.signature,
      units: { front: m.front.map(slotUnits), back: m.back.map(slotUnits) },
      splits: { front: splits(m.front), back: splits(m.back) },
    };
  });
  const zones = players.flatMap((player) =>
    ZONES.map((z) => {
      const m = battlefieldModel(v, player, uiKey);
      const mine = z.flip ? player !== v.viewer : player === v.viewer;
      const fit = fitBattlefield(z.w, z.h, m.front, m.back, m.walkers, m.depth);
      return { player, w: z.w, h: z.h, mine, fit, placed: placeBattlefield(m, fit, z, mine, attacking).map(placedOut) };
    }),
  );
  const cases = CASES.map((c) => {
    const table = seatTable(c.viewport, players, c.insets, c.depth);
    const { nodes, fits } = tableNodes(v, table, uiKey, attacking);
    return {
      ...c,
      table: tableOut(table),
      bounds: tableBounds(table),
      fits: [...fits],
      nodes: nodes.map(nodeOut),
      piles: pileNodes(v, table).map(nodeOut),
    };
  });
  const tokenKeys = v.battlefield.filter((o) => o.isToken).map((o) => [o.id, tokenKey(o)]);
  return { uiKeys, attackers, tokenKeys, models, zones, cases };
}

// ---------------------------------------------------------------------------------------------------------------------
// Motion: a scripted run of the springs, on poses taken from a snapshot

type StartRule = { kind: "lift"; lift: number } | { kind: "none" };
type Op =
  | { op: "setTargets"; targets: [string, CardPose][]; start: StartRule }
  | { op: "step"; dt: number }
  | { op: "settle"; dt: number; max: number }
  | { op: "kick"; uid: string; amount: number; random: number }
  | { op: "remember"; uid: string; pose: CardPose };

const startOf = (r: StartRule) =>
  r.kind === "lift" ? (_uid: string, t: CardPose): CardPose => ({ ...t, x: 0, z: 0, y: t.y + r.lift }) : () => undefined;

function motionRun(speed: number, ops: Op[], tracked: string[]) {
  const springs = new Springs(speed);
  return ops.map((op) => {
    let result: Record<string, unknown> = {};
    switch (op.op) {
      case "setTargets":
        springs.setTargets(new Map(op.targets), startOf(op.start));
        break;
      case "step":
        result = { moving: springs.step(op.dt) };
        break;
      case "settle": {
        let steps = 0;
        let moving = true;
        while (moving && steps < op.max) {
          moving = springs.step(op.dt);
          steps++;
        }
        result = { moving, steps };
        break;
      }
      case "kick":
        springs.kick(op.uid, op.amount, () => op.random);
        break;
      case "remember":
        springs.remember(op.uid, op.pose);
        break;
    }
    const state = tracked.map((uid) => {
      const pose = springs.pose(uid);
      const target = springs.target(uid);
      return [uid, springs.has(uid), pose ? { ...pose } : null, target ? { ...target } : null];
    });
    return { ...op, ...result, state };
  });
}

function motionFixture(a: CardNode[], b: CardNode[]) {
  const pick = (nodes: CardNode[], uids: string[]) =>
    uids.flatMap((uid) => {
      const n = nodes.find((x) => x.uid === uid);
      return n ? [[uid, n.pose] as [string, CardPose]] : [];
    });
  const first = a.slice(0, 12).map((n) => n.uid);
  const extra = b.find((n) => !first.includes(n.uid))?.uid;
  const kept = first.slice(0, 8);
  const hand: CardPose = { x: 1.5, y: 0.25, z: 3.2, w: 0.62, h: 0.86, rot: -6 };
  const ops: Op[] = [
    { op: "setTargets", targets: pick(a, first), start: { kind: "lift", lift: 0.6 } },
    { op: "step", dt: 1 / 60 },
    { op: "step", dt: 1 / 60 },
    { op: "step", dt: 1 / 60 },
    { op: "step", dt: 0.05 },
    { op: "remember", uid: "hand:h1", pose: hand },
    {
      op: "setTargets",
      targets: [...pick(b, kept), ...(extra ? pick(b, [extra]) : []), ["hand:h1", { ...hand, x: -0.5, z: 1, rot: 0 }]],
      start: { kind: "none" },
    },
    { op: "kick", uid: kept[0] as string, amount: 0.15, random: 0.3 },
    { op: "step", dt: 1 / 30 },
    { op: "step", dt: 1 / 30 },
    // The cards left come back from where they were.
    { op: "setTargets", targets: pick(a, first), start: { kind: "lift", lift: 0.6 } },
    { op: "step", dt: 0.1 },
    { op: "settle", dt: 1 / 60, max: 600 },
    { op: "step", dt: 1 / 60 },
  ];
  const tracked = [...first, ...(extra ? [extra] : []), "hand:h1"];
  // Single springs (the time step split when too long, another stiffness).
  const springRuns = [
    { dt: 1 / 60, stiffness: STIFFNESS },
    { dt: 0.1, stiffness: STIFFNESS },
    { dt: 1 / 45, stiffness: 90 },
  ].map(({ dt, stiffness }) => {
    const s = {
      pose: { x: 0, y: 0.5, z: -1, w: 0.6, h: 0.72, rot: 0 },
      vel: { x: 0, y: 0, z: 0, w: 0, h: 0, rot: 0 },
      target: { x: 3, y: 0.004, z: 2, w: 1.1, h: 1.32, rot: 17 },
    };
    const start = structuredClone(s);
    const steps = [];
    for (let i = 0; i < 400; i++) {
      const moving = stepSpring(s, dt, stiffness);
      steps.push({ moving, pose: { ...s.pose }, vel: { ...s.vel } });
      if (!moving) break;
    }
    return { ...start, dt, stiffness, steps };
  });
  return {
    springs: springRuns,
    runs: [1, 2.5, Number.POSITIVE_INFINITY].map((speed) => ({
      speed: Number.isFinite(speed) ? speed : null,
      ops: motionRun(speed, ops, tracked),
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Small functions over grids of inputs

function functionsFixture() {
  const walker = [];
  for (const n of [0, 1, 2, 3, 5, 8, 40])
    for (const cardW of [28, 64, 100, 160])
      for (const height of [120, 260, 400, 900]) walker.push({ n, cardW, height, step: walkerStep(n, cardW, height) });
  const hand = [];
  for (const width of [300, 640, 1200, 2000])
    for (const cardW of [0, 70, 100, 140])
      for (const n of [0, 1, 2, 7, 15, 30]) {
        const spread = fanSpread(width, cardW);
        hand.push({
          width,
          cardW,
          n,
          step: fitHand(width, cardW, n),
          spread,
          fan: Array.from({ length: n }, (_, i) => handFan(i, n, spread)),
        });
      }
  return { walkerStep: walker, hand };
}

const CONSTANTS = {
  CARD_RATIO,
  PERM_RATIO,
  TAP_DEG,
  TAP_W,
  LAND_SCALE,
  TOKEN_OFFSET,
  TOKEN_SHADOWS,
  TOKEN_GROUP_MIN,
  ATTACH_PEEK,
  MIN_W,
  GAP,
  SEPARATOR,
  WALKER_MIN_PEEK,
  HAND_STEP,
  HAND_MIN_STEP,
  PLACEMENT_PAD_X: PAD_X,
  PLACEMENT_PAD_Y: PAD_Y,
  ADVANCE,
  PX,
  STACK_STEP,
  PILE_STEP,
  PILE_MAX,
  STIFFNESS,
};

// ---------------------------------------------------------------------------------------------------------------------
// Output

/** JSON indented by level, short arrays and objects kept on one line (readable diffs, small files). */
function pretty(v: unknown, indent = ""): string {
  const flat = JSON.stringify(v) ?? "null";
  if (v === null || typeof v !== "object" || flat.length + indent.length <= 128) return flat;
  const inner = `${indent} `;
  if (Array.isArray(v)) return `[\n${v.map((x) => inner + pretty(x, inner)).join(",\n")}\n${indent}]`;
  const entries = Object.entries(v).filter(([, x]) => x !== undefined);
  return `{\n${entries.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${pretty(x, inner)}`).join(",\n")}\n${indent}}`;
}

mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith(".json")) rmSync(join(OUT, f));
const write = (file: string, data: unknown) => {
  const text = `${pretty(data)}\n`;
  writeFileSync(join(OUT, file), text);
  return text.length;
};

let total = 0;
let count = 0;
const all: Snapshot[] = [];
GAMES.forEach((g, gi) => {
  const t0 = Date.now();
  const snaps = snapshots(g, gi);
  for (const snap of snaps) {
    const { view, ...meta } = snap;
    const size = write(`${snap.name}.json`, { ...meta, players: [view.viewer, ...view.opponents], view, ...layoutOf(snap) });
    total += size;
    count++;
    console.log(`${snap.name}: turn ${snap.turn}, ${view.battlefield.length} permanents, ${(size / 1024).toFixed(0)} KB`);
  }
  all.push(...snaps);
  console.log(`${g.name}: ${snaps.length} snapshots in ${Date.now() - t0} ms`);
});

const motionSource = all.find((s) => s.game === "commander" && s.trigger === "crowded") ?? all[0];
if (motionSource) {
  const v = motionSource.view;
  const players = [v.viewer, ...v.opponents];
  const [a, b] = [CASES[0], CASES[2]].map((c) => {
    const table = c && seatTable(c.viewport, players, c.insets, c.depth);
    return table
      ? tableNodes(
          v,
          table,
          () => "",
          (o) => o.attacking,
        ).nodes
      : [];
  });
  total += write("motion.json", { source: motionSource.name, ...motionFixture(a ?? [], b ?? []) });
}
total += write("functions.json", functionsFixture());
total += write("constants.json", CONSTANTS);
count += 3;
console.log(`${count} files, ${(total / 1024).toFixed(0)} KB in ${OUT}`);
