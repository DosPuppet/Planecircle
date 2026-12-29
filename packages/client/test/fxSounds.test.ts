import type { CardFace, GameEvent, GameView, ObjectView, StackItemView } from "@mtgx/engine";
import { describe, expect, it } from "vitest";
import type { Cue } from "../src/audio/eventSounds";
import { boardSounds, type Ear, fxSounds } from "../src/audio/fxSounds";
import { MATTERS, matterOf, ONCE, RATE, SECONDS } from "../src/audio/matter";
import { ACTS, beatsAt } from "../src/board/beats";
import { type Fx3d, fxFor, resolvingFx, type Spot } from "../src/board3d/fxmap";

const beats = beatsAt(1);
/** p1 on the left of the screen, p2 on the right; a card where its uid says ("left…", "right…"), else in the middle. */
const side = (s: Spot) => {
  const name = s.uid ?? s.stack ?? "";
  if (name.startsWith("left") || (!name && s.player === "p1")) return -0.5;
  return name.startsWith("right") || (!name && s.player === "p2") ? 0.5 : 0;
};
const ear: Ear = { me: "p1", side, speed: 1 };
const hear = (fx: Fx3d[], over: Partial<Ear> = {}) => fxSounds(fx, { ...ear, ...over });
const keys = (cues: Cue[]) => cues.map((c) => c.key);
const cue = (cues: Cue[], key: string) => cues.find((c) => c.key === key) as Cue;

const card = (id: string, over: Partial<ObjectView> = {}) =>
  ({
    id,
    uid: id,
    defId: id,
    controller: "p1",
    owner: "p1",
    types: ["Creature"],
    typeLine: "Creature — Bear",
    colors: ["G"],
    manaCost: "{1}{G}",
    basePower: 2,
    counters: {},
    ...over,
  }) as unknown as ObjectView;
const view = (battlefield: ObjectView[] = [], over: Partial<GameView> = {}) =>
  ({ viewer: "p1", battlefield, stack: [], players: { p1: {}, p2: {} }, ...over }) as unknown as GameView;
const faces: Record<string, CardFace> = {};
const all = (events: GameEvent[], now: GameView, prev: GameView | null) =>
  boardSounds(fxFor(events, now, prev, faces, beats), ear, events, now, prev, faces);

describe("sounds of the 3D board's effects", () => {
  it("a fighter is heard as it lunges, then as it strikes; what it strikes answers from its own side", () => {
    const bear = card("left", { attacking: true } as Partial<ObjectView>);
    const wall = card("right", { controller: "p2", blocking: "left", colors: ["W"] } as Partial<ObjectView>);
    const cues = all(
      [{ type: "damage", sourceDefId: "left", target: "right", targetDefId: "right", amount: 2, combat: true }],
      view([bear, wall]),
      view([bear, wall]),
    );
    expect(keys(cues)).toEqual(["lunge", "blow"]);
    expect(cue(cues, "lunge")).toMatchObject({ delay: 0, shape: { side: -0.5, to: 0.5, time: ACTS.strike } });
    expect(cue(cues, "blow")).toMatchObject({ delay: beats.strike, shape: { side: 0.5, color: "G", power: 2 / 7 } });
  });

  it("a spell's damage strikes with its magic, not with a body", () => {
    const cues = hear([{ kind: "burst", uid: "right", from: { stack: "s" }, colors: ["R"], amount: 3, delay: 0.1 }]);
    expect(cues).toMatchObject([{ key: "blast", delay: 0.1, shape: { color: "R", side: 0.5 } }]);
  });

  it("a permanent: the air as it comes, then its landing, by what it is", () => {
    const heard = (how: Fx3d["how"]) =>
      hear([{ kind: "rune", rune: "summon", uid: "right", how, colors: ["B"], power: 0.9, time: 0.6, delay: 0.2 }]);
    expect(keys(heard("slam"))).toEqual(["arrive", "landing", "resolve"]);
    expect(keys(heard("drift"))).toEqual(["arrive", "alight", "resolve"]);
    expect(keys(heard("descend"))).toEqual(["arrive", "descend", "resolve"]);
    const cues = heard("slam");
    expect(cue(cues, "arrive")).toMatchObject({ delay: 0.2, shape: { time: 0.6 } });
    expect(cue(cues, "landing").delay).toBeCloseTo(0.8);
    expect(cue(cues, "landing").shape).toMatchObject({ color: "B", power: 0.9, side: 0.5 });
  });

  it("a spell resolving gathers, flies from its caster to its target, and strikes with its update", () => {
    const item = {
      id: "s",
      uid: "left-spell",
      kind: "spell",
      controller: "p1",
      typeLine: "Instant",
      manaCost: "{R}",
      targets: ["right"],
    } as unknown as StackItemView;
    const cues = hear(resolvingFx(item, view([card("right")]), 1));
    expect(keys(cues)).toEqual(["gather", "flight"]);
    const [gather, flight] = cues as [Cue, Cue];
    expect(gather.shape?.time).toBeCloseTo(flight.delay);
    expect(flight.delay + (flight.shape?.time ?? 0)).toBeCloseTo(1);
    expect(flight.shape).toMatchObject({ side: -0.5, to: 0.5, color: "R" });
  });

  it("your wounds are heard otherwise than a rival's, a rival's gains from afar", () => {
    expect(keys(hear([{ kind: "wound", player: "p1", amount: 3, delay: 0 }]))).toEqual(["hurt"]);
    expect(keys(hear([{ kind: "wound", player: "p2", amount: 3, delay: 0 }]))).toEqual(["wound"]);
    const [mine, theirs] = ["p1", "p2"].map((player) => hear([{ kind: "heal", player, amount: 4, delay: 0 }])[0] as Cue);
    expect(theirs?.gain).toBeLessThan(mine?.gain as number);
  });

  it("lands tapped together: one card sound, then a drop of mana each, one after the other", () => {
    const lands = Array.from(
      { length: 9 },
      (_, i): Fx3d => ({ kind: "flow", from: { uid: `left${i}` }, colors: ["U"], delay: 0 }),
    );
    const cues = hear(lands);
    expect(keys(cues)).toEqual(["tap", ...Array(6).fill("mana")]);
    const mana = cues.filter((c) => c.key === "mana");
    expect(mana.map((c) => c.shape?.rank)).toEqual([0, 1, 2, 3, 4, 5]);
    for (let i = 1; i < mana.length; i++) {
      expect((mana[i] as Cue).delay).toBeGreaterThan((mana[i - 1] as Cue).delay);
      expect((mana[i] as Cue).gain).toBeLessThan((mana[i - 1] as Cue).gain);
    }
  });

  it("a massacre: a few cards are heard burning, softer and softer, each as it burns", () => {
    const cues = hear(
      Array.from({ length: 14 }, (_, i): Fx3d => ({ kind: "embers", uid: `c${i}`, colors: ["W"], delay: i * 0.2 })),
    );
    expect(cues).toHaveLength(6);
    expect(cues.map((c) => c.delay)).toEqual([0, 1, 2, 3, 4, 5].map((i) => i * 0.2));
    expect(cues[0]?.shape?.time).toBe(ACTS.burn);
  });

  it("an attack: one horn, and every attacker on its feet", () => {
    const cues = hear([1, 2, 3].map((i): Fx3d => ({ kind: "charge", uid: `c${i}`, power: 0.5, delay: i * 0.06 })));
    expect(keys(cues)).toEqual(["attack", "stomp", "stomp", "stomp"]);
    expect(cues[1]?.delay).toBeCloseTo(0.06 + ACTS.rear);
  });

  it("the fast mode: the scenes' own times are shorter, an effect's are as they are told", () => {
    const cues = hear([{ kind: "charge", uid: "c", delay: 0.1 }], { speed: 5 });
    expect(cues[1]?.delay).toBeCloseTo(0.1 + ACTS.rear / 5);
  });

  it("what no picture shows keeps the sound of its event; what one shows is not heard twice", () => {
    expect(keys(all([{ type: "gameStart", startingPlayer: "p1" }], view(), null))).toEqual(["shuffle"]);
    // A land put down, on the table: its landing and its color, no other card sound.
    const land = card("left", {
      types: ["Land"],
      typeLine: "Basic Land — Forest",
      subtypes: ["Forest"],
      colors: [],
    } as Partial<ObjectView>);
    const played = all([{ type: "playLand", player: "p1", objectId: "left", defId: "left" }], view([land]), view());
    expect(keys(played)).toEqual(["land", "settle"]);
    expect(cue(played, "land").delay).toBeCloseTo(beats.landing(land));
    expect(cue(played, "settle").shape?.color).toBe("G");
    // An ability of something that is not on the table.
    expect(keys(all([{ type: "trigger", player: "p1", stackId: "x", defId: "emblem" } as GameEvent], view(), view()))).toEqual([
      "ability",
    ]);
    const over = all([{ type: "gameOver", winner: "p1" }], view(), view());
    expect(keys(over).sort()).toEqual(["finale", "win"]);
  });

  it("every effect of the board has a sound", () => {
    const kinds: Record<Fx3d["kind"], Partial<Fx3d>> = {
      burst: {},
      strike: { to: { uid: "right" } },
      wound: {},
      heal: {},
      embers: {},
      depart: { how: "exile" },
      rune: { rune: "spell" },
      spawn: {},
      dust: {},
      clash: { to: { uid: "right" } },
      charge: {},
      sparkle: {},
      wither: {},
      flip: {},
      bind: { to: { uid: "right" } },
      gather: { from: { stack: "s" }, time: 0.6 },
      bolt: { from: { stack: "s" }, to: { uid: "right" }, time: 0.3 },
      nova: { from: { stack: "s" } },
      shatter: { from: { stack: "s" } },
      flow: { from: { uid: "left" } },
      taint: {},
      crown: {},
      sweep: {},
      finale: {},
    };
    for (const [kind, over] of Object.entries(kinds) as [Fx3d["kind"], Partial<Fx3d>][]) {
      const cues = hear([{ kind, uid: "left", player: "p1", delay: 0, ...over }]);
      expect(cues.length, kind).toBeGreaterThan(0);
      for (const c of cues) {
        expect(Number.isFinite(c.delay) && c.delay >= 0 && c.gain > 0, `${kind}: ${c.key}`).toBe(true);
        expect(Math.abs(c.shape?.side ?? 0)).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("matters", () => {
  it.each(MATTERS)("%s: sound, as loud as the others, never beyond 1; a loop has no seam", (kind) => {
    const d = matterOf(kind);
    expect(d).toHaveLength(RATE * SECONDS);
    let peak = 0;
    let sum = 0;
    const heard = ONCE.has(kind) ? d.length * 0.2 : d.length;
    let steps = 0;
    for (let i = 0; i < d.length; i++) {
      const v = d[i] as number;
      peak = Math.max(peak, Math.abs(v));
      if (i < heard) sum += v * v;
      if (i) steps = Math.max(steps, Math.abs(v - (d[i - 1] as number)));
    }
    expect(Number.isFinite(sum)).toBe(true);
    expect(peak).toBeLessThanOrEqual(1);
    const rms = Math.sqrt(sum / heard);
    expect(rms).toBeGreaterThan(0.17);
    expect(rms).toBeLessThan(0.24);
    // From its last sample to its first, no more than inside.
    if (!ONCE.has(kind)) expect(Math.abs((d[0] as number) - (d[d.length - 1] as number))).toBeLessThanOrEqual(steps);
    // The same at every visit.
    expect(matterOf(kind)[1234]).toBe(d[1234]);
  });
});
