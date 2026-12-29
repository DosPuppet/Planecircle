/** 3D board (PLAN-W W7, PLAN-AC): engine events → effects, on the right card or seat, from the right place, in step with sounds and numbers. */
import type { CardFace, GameEvent, GameView, ObjectView, StackItemView } from "@mtgx/engine";
import { describe, expect, it } from "vitest";
import { type Beats, beatsAt } from "../../src/board/beats";
import { costColors, FLIGHT, fxFor, landColors, resolvingFx } from "../../src/board3d/fxmap";

const perm = (id: string, over: Partial<ObjectView> = {}) =>
  ({
    id,
    uid: `u-${id}`,
    defId: `d-${id}`,
    controller: "me",
    owner: "me",
    colors: [],
    counters: {},
    types: ["Creature"],
    typeLine: "Creature — Bear",
    isToken: false,
    ...over,
  }) as unknown as ObjectView;
const view = (battlefield: ObjectView[], stack: unknown[] = []) =>
  ({ viewer: "me", battlefield, stack, players: { me: {}, foe: {} } }) as unknown as GameView;
const spell = (id: string, over: Partial<StackItemView> = {}) =>
  ({
    id,
    uid: `u-${id}`,
    kind: "spell",
    controller: "me",
    sourceId: id,
    targets: [],
    typeLine: "Instant",
    ...over,
  }) as unknown as StackItemView;
const faces = { bolt: { manaCost: "{R}" }, growth: { manaCost: "{1}{G}{U}" } } as unknown as Record<string, CardFace>;
const beats: Beats = { strike: 0.2, landing: () => 0.5 };
const hit = (target: string, amount: number, over: object = {}) =>
  ({ type: "damage", sourceDefId: "bolt", target, targetDefId: "bear", amount, combat: false, ...over }) as GameEvent;

describe("3D board effects", () => {
  it("damage bursts on the card hit, a step apart, in the colors of what deals it", () => {
    const both = view([perm("a"), perm("b")]);
    expect(fxFor([hit("a", 3), hit("b", 2)], both, both, faces)).toEqual([
      { kind: "burst", uid: "u-a", amount: 3, colors: ["R"], delay: 0 },
      { kind: "burst", uid: "u-b", amount: 2, colors: ["R"], delay: 0.22 },
    ]);
  });

  it("fighters lunge, each once, and their blow lands a beat later: on a card, on a player", () => {
    const before = view([
      perm("a", { attacking: true, colors: ["G"] } as object),
      perm("c", { attacking: true, colors: ["B"] } as object),
      perm("b", { blocking: "a", controller: "foe", colors: ["W"] }),
    ]);
    const events: GameEvent[] = [
      hit("b", 3, { sourceDefId: "d-a", combat: true }),
      hit("a", 2, { sourceDefId: "d-b", combat: true }),
      hit("foe", 4, { sourceDefId: "d-c", targetDefId: undefined, combat: true }),
      { type: "life", player: "foe", delta: -4, life: 16 },
    ];
    const fx = fxFor(events, before, before, faces, beats);
    expect(fx.map((f) => [f.kind, f.uid ?? f.player])).toEqual([
      ["strike", "u-a"],
      ["burst", "u-b"],
      ["strike", "u-b"],
      ["burst", "u-a"],
      ["strike", "u-c"],
      ["wound", "foe"],
    ]);
    expect(fx[0]).toMatchObject({ to: { uid: "u-b" }, colors: ["G"], delay: 0 });
    expect(fx[1]).toMatchObject({ from: { uid: "u-a" }, delay: 0.2 });
    expect(fx[4]).toMatchObject({ to: { player: "foe" }, colors: ["B"] });
    expect(fx[5]).toMatchObject({ amount: 4, colors: ["B"], from: { uid: "u-c" } });
    expect((fx[5]?.delay ?? 0) - (fx[4]?.delay ?? 0)).toBeCloseTo(0.2);
  });

  it("a creature that died is found in the previous view; it burns where it was, on its way to its owner's graveyard", () => {
    const fx = fxFor([{ type: "dies", objectId: "a", defId: "bear", to: "graveyard" }], view([]), view([perm("a")]), faces);
    expect(fx).toMatchObject([{ kind: "embers", uid: "u-a", player: "me", colors: ["R"], delay: 0 }]);
  });

  it("exiled, returned to a hand, phased out: each leaves its own way; milled cards are threads of light", () => {
    const go = (to: string, from = "battlefield") =>
      ({ type: "moved", owner: "me", objectId: "a", defId: "bear", from, to }) as unknown as GameEvent;
    const how = (to: string) => fxFor([go(to)], view([]), view([perm("a")]), faces).map((f) => [f.kind, f.how]);
    expect([how("exile"), how("hand"), how("phasedOut"), how("graveyard")]).toEqual([
      [["depart", "exile"]],
      [["depart", "bounce"]],
      [["depart", "phase"]],
      [],
    ]);
    expect(fxFor([go("graveyard", "library")], view([]), view([]), faces)).toMatchObject([
      { kind: "flow", from: { player: "me", pile: "library" }, to: { player: "me", pile: "graveyard" } },
    ]);
  });

  it("a spell draws runes in its colors on its caster's side; a token and a land have their own effect", () => {
    const events: GameEvent[] = [
      { type: "cast", player: "me", stackId: "s1", defId: "growth", targets: [] },
      { type: "token", objectId: "t", defId: "goblin", controller: "me" },
      { type: "playLand", player: "me", objectId: "l", defId: "forest" },
      { type: "life", player: "me", delta: 3, life: 23 },
      { type: "life", player: "me", delta: -2, life: 21 },
      { type: "turnStart", turn: 2, player: "me" },
    ];
    const after = view(
      [perm("t", { colors: ["R"], isToken: true }), perm("l", { types: ["Land"], subtypes: ["Forest"] })],
      [spell("s1")],
    );
    const fx = fxFor(events, after, view([]), faces, beats);
    expect(fx.map((f) => f.kind)).toEqual(["rune", "spawn", "dust", "heal", "wound", "sweep"]);
    expect(fx[0]).toMatchObject({ rune: "spell", player: "me", colors: ["G", "U"], to: { stack: "u-s1" } });
    expect(fx[1]).toMatchObject({ uid: "u-t", colors: ["R"] });
    expect(fx[2]).toMatchObject({ uid: "u-l", colors: ["G"], how: "drop", time: 0.5 });
    expect(fx[3]).toMatchObject({ player: "me", amount: 3 });
    expect(fx[4]).toMatchObject({ player: "me", amount: 2 });
  });

  it("a permanent entering, once: how it comes, and from which pile; an ability: a small circle under its source", () => {
    const src = perm("src", { colors: ["B"] });
    const after = view(
      [src, perm("bear", { colors: ["G"], typeLine: "Legendary Planeswalker — Bear" })],
      [{ id: "s9", sourceId: "src" }],
    );
    const events: GameEvent[] = [
      { type: "activate", player: "me", stackId: "s9", defId: "x", targets: [] },
      { type: "moved", owner: "me", objectId: "bear", defId: "bear", from: "graveyard", to: "battlefield" },
    ];
    const fx = fxFor(events, after, view([src]), faces, beats);
    expect(fx).toHaveLength(2);
    expect(fx[0]).toEqual({ kind: "rune", rune: "ability", uid: "u-src", colors: ["B"], delay: 0 });
    expect(fx[1]).toMatchObject({
      rune: "summon",
      uid: "u-bear",
      colors: ["G"],
      how: "descend",
      time: 0.5,
      from: { player: "me", pile: "graveyard" },
    });
  });

  it("a creature spell resolving brings its creature once, before what its arrival triggers", () => {
    const bear = perm("bear", { uid: "u-s1" });
    const fx = fxFor(
      [{ type: "resolve", stackId: "s1", defId: "bear" } as GameEvent],
      view([bear]),
      view([], [spell("s1")]),
      faces,
      beats,
    );
    expect(fx.map((f) => [f.kind, f.rune, f.uid])).toEqual([["rune", "summon", "u-s1"]]);
  });

  it("attackers rear up one after the other; blockers clash with them; counters gained sparkle or wither", () => {
    const events = [
      { type: "attack", player: "me", attackers: [{ id: "a" }, { id: "c" }] },
      { type: "block", player: "me", blocks: [{ blocker: "b", attacker: "a", blockerDefId: "x", attackerDefId: "y" }] },
    ] as unknown as GameEvent[];
    const before = view([perm("a"), perm("c"), perm("b", { counters: { "+1/+1": 1 } })]);
    const after = view([perm("a"), perm("c", { counters: { "-1/-1": 1 } }), perm("b", { counters: { "+1/+1": 3 } })]);
    const fx = fxFor(events, after, before, faces);
    expect(fx.map((f) => [f.kind, f.uid])).toEqual([
      ["charge", "u-a"],
      ["charge", "u-c"],
      ["clash", "u-b"],
      ["wither", "u-c"],
      ["sparkle", "u-b"],
    ]);
    expect(fx[1]?.delay).toBeCloseTo(0.06);
    expect(fx[2]).toMatchObject({ to: { uid: "u-a" } });
    expect(fx[4]).toMatchObject({ amount: 2 });
  });

  it("the mana of the lands tapped flows to the spell it pays for", () => {
    const land = (tapped: boolean) => perm("l", { types: ["Land"], subtypes: ["Island"], tapped } as Partial<ObjectView>);
    const cast: GameEvent = { type: "cast", player: "me", stackId: "s1", defId: "bolt", targets: [] };
    const fx = fxFor([cast], view([land(true)], [spell("s1")]), view([land(false)]), faces);
    expect(fx.at(-1)).toEqual({ kind: "flow", from: { uid: "u-l" }, to: { stack: "u-s1" }, colors: ["U"], delay: 0 });
  });

  it("the delays stop growing at 2.2 s, and a storm of tokens shows its first ones", () => {
    const events = Array.from({ length: 20 }, (_, i) => hit("a", i + 1));
    const fx = fxFor(events, view([perm("a")]), null, faces);
    expect(Math.max(...fx.map((f) => f.delay))).toBe(2.2);
    const tokens = Array.from({ length: 30 }, (_, i) => perm(`t${i}`, { isToken: true }));
    const made = tokens.map((t) => ({ type: "token", objectId: t.id, defId: "x", controller: "me" }) as GameEvent);
    expect(fxFor(made, view(tokens), view([]), faces)).toHaveLength(8);
  });

  it("colors of a cost, and of what a land gives", () => {
    expect([costColors("{2}{W}{W}"), costColors("{3}"), costColors(undefined)]).toEqual([["W"], ["C"], ["C"]]);
    expect(landColors({ subtypes: ["Swamp", "Forest"], text: "" } as unknown as ObjectView)).toEqual(["B", "G"]);
    expect(landColors({ subtypes: [], text: "{T}: Add {C}. {T}: Add {R} or {W}." } as unknown as ObjectView)).toEqual(["R", "W"]);
  });
});

describe("a spell shown as it resolves", () => {
  const now = view([perm("a")], [spell("other")]);
  it("gathers, then flies to each of its targets so as to land with its update", () => {
    const fx = resolvingFx(spell("s1", { manaCost: "{R}", targets: ["a", "foe", "other"] }), now, 1);
    expect(fx.map((f) => [f.kind, f.to])).toEqual([
      ["gather", undefined],
      ["bolt", { uid: "u-a" }],
      ["bolt", { player: "foe" }],
      ["bolt", { stack: "u-other" }],
    ]);
    expect(fx[0]?.time).toBeCloseTo(1 - FLIGHT);
    for (const f of fx.slice(1)) expect(f.delay + (f.time ?? 0)).toBeCloseTo(1);
  });

  it("bursts where it is without a target; a permanent only gathers: it comes itself", () => {
    expect(resolvingFx(spell("s1"), now, 1).map((f) => f.kind)).toEqual(["gather", "nova"]);
    expect(resolvingFx(spell("s1", { typeLine: "Creature — Bear" }), now, 1).map((f) => f.kind)).toEqual(["gather"]);
  });

  it("nothing when there is no time for it", () => {
    expect(resolvingFx(spell("s1"), now, 0.1)).toEqual([]);
    expect(beatsAt(Number.POSITIVE_INFINITY).strike).toBe(0);
  });
});
