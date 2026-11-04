import { buildDeck, deckById } from "@mtgx/cards";
import { describe, expect, it } from "vitest";
import { autopilotDecision, DEFAULT_AUTOPILOT } from "../src/autopilot";
import { createGame, submit } from "../src/game";
import { legalActions } from "../src/legal";
import { solvePayment } from "../src/mana";
import { chars } from "../src/state";
import { act, attack, cast, customCard, idOf, idsOf, passAccepting, passBoth, passUntil, scenario } from "./helpers";

const [green, red] = [deckById("welcome-green"), deckById("welcome-red")];

describe("start of game", () => {
  it("deals 7 cards and asks the first player for the mulligan", () => {
    const { state } = createGame({
      seed: 1,
      startingPlayer: "p1",
      players: [
        { id: "p1", name: "A", deck: buildDeck(green) },
        { id: "p2", name: "B", deck: buildDeck(red) },
      ],
    });
    expect(state.players.p1?.hand).toHaveLength(7);
    expect(state.players.p2?.hand).toHaveLength(7);
    expect(state.pending).toEqual({ kind: "mulligan", player: "p1", mulligans: 0, bottom: 0 });
  });

  it("London mulligan: draw 7 again and put one card on the bottom", () => {
    let { state: s } = createGame({
      seed: 1,
      startingPlayer: "p1",
      players: [
        { id: "p1", name: "A", deck: buildDeck(green) },
        { id: "p2", name: "B", deck: buildDeck(red) },
      ],
    });
    const first = [...(s.players.p1?.hand ?? [])];
    s = act(s, "p1", { type: "mulligan" });
    // 103.5: p2 decides in turn before p1 takes their mulligan.
    expect(s.players.p1?.hand).toEqual(first);
    expect(s.pending).toEqual({ kind: "mulligan", player: "p2", mulligans: 0, bottom: 0 });
    s = act(s, "p2", { type: "keep" });
    expect(s.players.p1?.hand).toHaveLength(7);
    expect(s.pending).toEqual({ kind: "mulligan", player: "p1", mulligans: 1, bottom: 1 });
    s = act(s, "p1", { type: "keep" });
    expect(s.pending).toEqual({ kind: "bottomCards", player: "p1", count: 1 });
    s = act(s, "p1", { type: "bottom", cards: [s.players.p1?.hand[0] as string] });
    expect(s.players.p1?.hand).toHaveLength(6);
    expect(s.players.p1?.library).toHaveLength(34); // welcome deck: 40 cards
  });

  it("103.5: players who take a mulligan in the same round take it together", () => {
    let { state: s } = createGame({
      seed: 1,
      startingPlayer: "p1",
      players: [
        { id: "p1", name: "A", deck: buildDeck(green) },
        { id: "p2", name: "B", deck: buildDeck(red) },
      ],
    });
    s = act(s, "p1", { type: "mulligan" });
    s = act(s, "p2", { type: "mulligan" });
    expect(s.players.p1?.mulligans).toBe(1);
    expect(s.players.p2?.mulligans).toBe(1);
    expect(s.pending).toEqual({ kind: "mulligan", player: "p1", mulligans: 1, bottom: 1 });
  });

  it("the first player does not draw on their first turn", () => {
    let { state: s } = createGame({
      seed: 3,
      startingPlayer: "p1",
      players: [
        { id: "p1", name: "A", deck: buildDeck(green) },
        { id: "p2", name: "B", deck: buildDeck(red) },
      ],
    });
    s = act(s, "p1", { type: "keep" });
    s = act(s, "p2", { type: "keep" });
    s = passUntil(s, (x) => x.turn.step === "main1");
    expect(s.turn.number).toBe(1);
    expect(s.players.p1?.hand).toHaveLength(7);
    s = passUntil(s, (x) => x.turn.number === 2 && x.turn.step === "main1");
    expect(s.players.p2?.hand).toHaveLength(8);
  });
});

describe("terrains, sorts et paiement automatique", () => {
  it("joue un terrain par tour", () => {
    let s = scenario({ p1: { hand: ["Forest", "Forest"] } });
    const [f1, f2] = idsOf(s, "p1", "hand", "Forest") as [string, string];
    s = act(s, "p1", { type: "playLand", card: f1 });
    expect(idsOf(s, "p1", "battlefield", "Forest")).toHaveLength(1);
    expect(() => act(s, "p1", { type: "playLand", card: f2 })).toThrow();
  });

  it("casts a creature paying automatically, keeping the mana creatures untapped", () => {
    let s = scenario({ p1: { battlefield: ["Forest", "Forest", "Llanowar Elves"], hand: ["Bear Cub"] } });
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Bear Cub") });
    expect(s.stack).toHaveLength(1);
    expect(idsOf(s, "p1", "battlefield", "Forest").every((id) => s.objects[id]?.tapped)).toBe(true);
    expect(s.objects[idOf(s, "p1", "battlefield", "Llanowar Elves")]?.tapped).toBe(false);
    s = passBoth(s);
    expect(s.stack).toHaveLength(0);
    const bear = idOf(s, "p1", "battlefield", "Bear Cub");
    expect(s.objects[bear]?.controller).toBe("p1");
  });

  it("refuses a spell without enough mana (the state does not change)", () => {
    const s = scenario({ p1: { battlefield: ["Forest"], hand: ["Bear Cub"] } });
    expect(() => act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Bear Cub") })).toThrow(/Not enough mana/);
    expect(legalActions(s, "p1").some((a) => a.type === "cast")).toBe(false);
  });

  it("the solver uses the mana pool first", () => {
    let s = scenario({ p1: { battlefield: ["Forest", "Forest"], hand: ["Giant Growth"] } });
    s = act(s, "p1", { type: "tapForMana", source: idsOf(s, "p1", "battlefield", "Forest")[0] as string, ability: 0 });
    expect(s.players.p1?.manaPool.G).toBe(1);
    const plan = solvePayment(s, "p1", { generic: 0, colored: { G: 1 }, x: 0 });
    expect(plan?.taps).toHaveLength(0);
  });

  it("a creature that arrived this turn cannot attack or tap", () => {
    let s = scenario({ p1: { battlefield: ["Forest", "Forest"], hand: ["Bear Cub"] } });
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Bear Cub") });
    s = passBoth(s);
    s = passUntil(s, (x) => x.turn.step !== "main1");
    // No possible attacker: the declaration step asks nothing.
    expect(s.pending?.kind).toBe("priority");
    expect(s.combat?.attackers ?? []).toHaveLength(0);
  });
});

describe("pile et cibles", () => {
  it("LIFO: the response resolves first (Giant Growth saves the creature)", () => {
    let s = scenario({
      p1: { battlefield: ["Mountain"], hand: ["Burst Lightning"] },
      p2: { battlefield: ["Forest", "Bear Cub"], hand: ["Giant Growth"] },
    });
    const bear = idOf(s, "p2", "battlefield", "Bear Cub");
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Burst Lightning"), targets: { t: [bear] } });
    s = act(s, "p1", { type: "pass" });
    expect(s.pending).toEqual({ kind: "priority", player: "p2" });
    s = act(s, "p2", { type: "cast", card: idOf(s, "p2", "hand", "Giant Growth"), targets: { t: [bear] } });
    s = passBoth(s); // Giant Growth
    expect(chars(s, bear).power).toBe(5);
    s = passBoth(s); // Burst Lightning
    expect(s.objects[bear]?.damage).toBe(2);
    expect(s.battlefield).toContain(bear);
  });

  it("rule 400.7: a spell whose target died does not resolve", () => {
    let s = scenario({
      p1: { battlefield: ["Forest", "Bear Cub"], hand: ["Giant Growth"] },
      p2: { battlefield: ["Mountain"], hand: ["Burst Lightning"] },
    });
    const bear = idOf(s, "p1", "battlefield", "Bear Cub");
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Giant Growth"), targets: { t: [bear] } });
    s = act(s, "p1", { type: "pass" });
    s = act(s, "p2", { type: "cast", card: idOf(s, "p2", "hand", "Burst Lightning"), targets: { t: [bear] } });
    s = passBoth(s); // Burst tue l'ours
    expect(s.objects[bear]).toBeUndefined();
    const deadBear = idOf(s, "p1", "graveyard", "Bear Cub");
    expect(deadBear).not.toBe(bear);
    const { events } = submit(s, s.pending?.player as string, { type: "pass" });
    const after = submit(submit(s, "p1", { type: "pass" }).state, "p2", { type: "pass" });
    expect([...events, ...after.events].some((e) => e.type === "fizzle")).toBe(true);
    expect(idsOf(after.state, "p1", "graveyard", "Giant Growth")).toHaveLength(1);
  });

  it("hexproof: no opposing target", () => {
    const hexproof = customCard({ name: "Protected Bear", power: 2, toughness: 2, keywords: ["hexproof"] });
    const s = scenario({ p1: { battlefield: ["Mountain"], hand: ["Burst Lightning"] }, p2: { battlefield: [hexproof] } });
    const cast = legalActions(s, "p1").find((a) => a.type === "cast");
    expect(cast?.type === "cast" && cast.modes[0]?.targets[0]?.legal).toEqual(["p1", "p2"]);
  });

  it("kicker : Burst Lightning inflige 4", () => {
    let s = scenario({ p1: { battlefield: Array(5).fill("Mountain"), hand: ["Burst Lightning"] } });
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Burst Lightning"), targets: { t: ["p2"] }, kicked: true });
    s = passBoth(s);
    expect(s.players.p2?.life).toBe(16);
  });

  it("sort modal : Abrade, mode blessures", () => {
    let s = scenario({
      p1: { battlefield: ["Mountain", "Mountain"], hand: ["Abrade"] },
      p2: { battlefield: ["Magnigoth Sentry"] },
    });
    const sentry = idOf(s, "p2", "battlefield", "Magnigoth Sentry");
    const opt = legalActions(s, "p1").find((a) => a.type === "cast");
    expect(opt?.type === "cast" && opt.modes.map((m) => m.index)).toEqual([0]); // pas d'artefact : mode 2 indisponible
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Abrade"), mode: 0, targets: { t: [sentry] } });
    s = passBoth(s);
    expect(s.objects[sentry]?.damage).toBe(3);
  });

  it("X and combat: Primal Might X=2 then combat", () => {
    let s = scenario({
      p1: { battlefield: ["Forest", "Forest", "Forest", "Bear Cub"], hand: ["Primal Might"] },
      p2: { battlefield: ["Fire Elemental"] },
    });
    const bear = idOf(s, "p1", "battlefield", "Bear Cub");
    const fire = idOf(s, "p2", "battlefield", "Fire Elemental");
    const opt = legalActions(s, "p1").find((a) => a.type === "cast");
    expect(opt?.type === "cast" && opt.xMax).toBe(2);
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Primal Might"), x: 2, targets: { a: [bear], b: [fire] } });
    s = passBoth(s);
    // The bear (4/4) deals 4 to the Elemental (5/4), which dies; the Elemental deals 5 to the bear, which dies too.
    expect(s.objects[fire]).toBeUndefined();
    expect(s.objects[bear]).toBeUndefined();
  });

  it("Bite Down uses the creature as the source (deathtouch)", () => {
    let s = scenario({
      p1: { battlefield: ["Forest", "Forest", "Thornweald Archer"], hand: ["Bite Down"] },
      p2: { battlefield: ["Quakestrider Ceratops"] },
    });
    const archer = idOf(s, "p1", "battlefield", "Thornweald Archer");
    const cera = idOf(s, "p2", "battlefield", "Quakestrider Ceratops");
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Bite Down"), targets: { a: [archer], b: [cera] } });
    s = passBoth(s);
    expect(s.objects[cera]).toBeUndefined();
  });

  it("tokens: Dragon Fodder creates two Goblins, which disappear when they die", () => {
    let s = scenario({ p1: { battlefield: ["Mountain", "Mountain", "Mountain"], hand: ["Dragon Fodder", "Burst Lightning"] } });
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Dragon Fodder") });
    s = passBoth(s);
    const goblins = idsOf(s, "p1", "battlefield", "Goblin");
    expect(goblins).toHaveLength(2);
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Burst Lightning"), targets: { t: [goblins[0] as string] } });
    s = passBoth(s);
    expect(idsOf(s, "p1", "battlefield", "Goblin")).toHaveLength(1);
    expect(s.players.p1?.graveyard.some((id) => s.objects[id]?.isToken)).toBe(false);
  });

  it("activated ability with sacrifice: Fanatical Firebrand", () => {
    let s = scenario({ p1: { battlefield: ["Fanatical Firebrand"] } });
    const fb = idOf(s, "p1", "battlefield", "Fanatical Firebrand");
    s = act(s, "p1", { type: "activate", source: fb, ability: 0, targets: { t: ["p2"] } });
    expect(idsOf(s, "p1", "graveyard", "Fanatical Firebrand")).toHaveLength(1);
    s = passBoth(s);
    expect(s.players.p2?.life).toBe(19);
  });
});

describe("combat", () => {
  function toCombat(s: ReturnType<typeof scenario>) {
    return passUntil(s, (x) => x.pending?.kind === "declareAttackers");
  }

  it("unblocked attack, vigilance", () => {
    let s = toCombat(scenario({ p1: { battlefield: ["Tajuru Pathwarden"] } }));
    const t = idOf(s, "p1", "battlefield", "Tajuru Pathwarden");
    s = act(s, "p1", { type: "declareAttackers", attackers: [{ id: t, defender: "p2" }] });
    expect(s.objects[t]?.tapped).toBe(false);
    s = passUntil(s, (x) => x.turn.step === "main2");
    expect(s.players.p2?.life).toBe(15);
  });

  it("trample: the excess goes to the player", () => {
    let s = toCombat(scenario({ p1: { battlefield: ["Tajuru Pathwarden"] }, p2: { battlefield: ["Bear Cub"] } }));
    const t = idOf(s, "p1", "battlefield", "Tajuru Pathwarden");
    const bear = idOf(s, "p2", "battlefield", "Bear Cub");
    s = act(s, "p1", { type: "declareAttackers", attackers: [{ id: t, defender: "p2" }] });
    s = passUntil(s, (x) => x.pending?.kind === "declareBlockers");
    s = act(s, "p2", { type: "declareBlockers", blocks: [{ blocker: bear, attacker: t }] });
    s = passUntil(s, (x) => x.pending?.kind === "choice");
    // Trample: the attacker assigns their damage (suggestion: 2 to the blocker, 3 to the player).
    const p = s.pending;
    expect(p?.kind === "choice" && p.request.type === "divide" && p.request.suggested).toEqual([2, 3]);
    // Illegal: damaging the player without lethal damage to the blocker.
    expect(() => act(s, "p1", { type: "choose", values: [1, 4] })).toThrow(/Trample/);
    s = act(s, "p1", { type: "choose", values: [2, 3] });
    s = passUntil(s, (x) => x.turn.step === "main2");
    expect(s.players.p2?.life).toBe(17);
    expect(s.objects[bear]).toBeUndefined();
  });

  it("deathtouch + trample: 1 damage is enough for the blocker", () => {
    const wurm = customCard({ name: "Guivre", power: 4, toughness: 4, keywords: ["deathtouch", "trample"] });
    let s = toCombat(scenario({ p1: { battlefield: [wurm] }, p2: { battlefield: ["Fire Elemental"] } }));
    const w = idsOf(s, "p1", "battlefield", "Guivre")[0] as string;
    const fire = idOf(s, "p2", "battlefield", "Fire Elemental");
    s = act(s, "p1", { type: "declareAttackers", attackers: [{ id: w, defender: "p2" }] });
    s = passUntil(s, (x) => x.pending?.kind === "declareBlockers");
    s = act(s, "p2", { type: "declareBlockers", blocks: [{ blocker: fire, attacker: w }] });
    s = passAccepting(s, (x) => x.turn.step === "main2");
    expect(s.players.p2?.life).toBe(17);
    expect(s.objects[fire]).toBeUndefined();
  });

  it("double strike: Raging Redcap kills a 2/2 in two steps and dies on the second hit", () => {
    let s = toCombat(scenario({ p1: { battlefield: ["Raging Redcap"] }, p2: { battlefield: ["Bear Cub"] } }));
    const r = idOf(s, "p1", "battlefield", "Raging Redcap");
    const bear = idOf(s, "p2", "battlefield", "Bear Cub");
    s = act(s, "p1", { type: "declareAttackers", attackers: [{ id: r, defender: "p2" }] });
    s = passUntil(s, (x) => x.pending?.kind === "declareBlockers");
    s = act(s, "p2", { type: "declareBlockers", blocks: [{ blocker: bear, attacker: r }] });
    s = passUntil(s, (x) => x.turn.step === "firstStrikeDamage");
    expect(s.objects[bear]?.damage).toBe(1);
    s = passUntil(s, (x) => x.turn.step === "main2");
    expect(s.objects[bear]).toBeUndefined();
    expect(s.objects[r]).toBeUndefined();
  });

  it("first strike: Kindled Fury allows killing without being damaged", () => {
    let s = toCombat(
      scenario({ p1: { battlefield: ["Mountain", "Swab Goblin"], hand: ["Kindled Fury"] }, p2: { battlefield: ["Bear Cub"] } }),
    );
    const g = idOf(s, "p1", "battlefield", "Swab Goblin");
    const bear = idOf(s, "p2", "battlefield", "Bear Cub");
    s = act(s, "p1", { type: "declareAttackers", attackers: [{ id: g, defender: "p2" }] });
    s = passUntil(s, (x) => x.pending?.kind === "declareBlockers");
    s = act(s, "p2", { type: "declareBlockers", blocks: [{ blocker: bear, attacker: g }] });
    expect(s.pending).toEqual({ kind: "priority", player: "p1" });
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Kindled Fury"), targets: { t: [g] } });
    s = passBoth(s);
    s = passUntil(s, (x) => x.turn.step === "main2");
    expect(s.objects[bear]).toBeUndefined();
    expect(s.objects[g]?.damage ?? 0).toBe(0);
  });

  it("flying and reach: only a creature with flying or reach blocks a flyer", () => {
    const flier = customCard({ name: "Oiseau", power: 1, toughness: 1, keywords: ["flying"] });
    let s = toCombat(scenario({ p1: { battlefield: [flier] }, p2: { battlefield: ["Bear Cub", "Magnigoth Sentry"] } }));
    const f = idsOf(s, "p1", "battlefield", "Oiseau")[0] as string;
    s = act(s, "p1", { type: "declareAttackers", attackers: [{ id: f, defender: "p2" }] });
    s = passUntil(s, (x) => x.pending?.kind === "declareBlockers");
    const bear = idOf(s, "p2", "battlefield", "Bear Cub");
    const sentry = idOf(s, "p2", "battlefield", "Magnigoth Sentry");
    expect(() => act(s, "p2", { type: "declareBlockers", blocks: [{ blocker: bear, attacker: f }] })).toThrow();
    s = act(s, "p2", { type: "declareBlockers", blocks: [{ blocker: sentry, attacker: f }] });
    expect(s.combat?.attackers[0]?.blocked).toBe(true);
  });

  it("menace: a single blocker is illegal", () => {
    const brute = customCard({ name: "Brute", power: 3, toughness: 3, keywords: ["menace"] });
    let s = toCombat(scenario({ p1: { battlefield: [brute] }, p2: { battlefield: ["Bear Cub", "Swab Goblin"] } }));
    const b = idsOf(s, "p1", "battlefield", "Brute")[0] as string;
    s = act(s, "p1", { type: "declareAttackers", attackers: [{ id: b, defender: "p2" }] });
    s = passUntil(s, (x) => x.pending?.kind === "declareBlockers");
    const bear = idOf(s, "p2", "battlefield", "Bear Cub");
    const gob = idOf(s, "p2", "battlefield", "Swab Goblin");
    expect(() => act(s, "p2", { type: "declareBlockers", blocks: [{ blocker: bear, attacker: b }] })).toThrow(/menace/);
    s = act(s, "p2", {
      type: "declareBlockers",
      blocks: [
        { blocker: bear, attacker: b },
        { blocker: gob, attacker: b },
      ],
    });
    // Two blockers: the attacker chooses the split (here 3 to the bear, 0 to the Goblin).
    s = passUntil(s, (x) => x.pending?.kind === "choice");
    s = act(s, "p1", { type: "choose", values: [3, 0] });
    s = passUntil(s, (x) => x.turn.step === "main2");
    expect(s.objects[b]).toBeUndefined();
    expect(idsOf(s, "p2", "battlefield", "Bear Cub")).toHaveLength(0);
    expect(idsOf(s, "p2", "battlefield", "Swab Goblin")).toHaveLength(1);
  });
});

describe("state-based actions and end of game", () => {
  it("0 point de vie : la partie se termine", () => {
    let s = scenario({ p1: { battlefield: ["Mountain"], hand: ["Boltwave"] }, p2: { life: 3 } });
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Boltwave") });
    s = passBoth(s);
    expect(s.over).toBe(true);
    expect(s.winner).toBe("p1");
    expect(s.pending).toBeNull();
  });

  it("drawing from an empty library loses", () => {
    let s = scenario({ active: "p2", step: "end", p1: { library: [] } });
    s = passUntil(s, (x) => x.over);
    expect(s.winner).toBe("p2");
  });

  it("cleanup: discard down to 7 cards", () => {
    let s = scenario({ step: "end", p1: { hand: Array(9).fill("Forest") } });
    s = passBoth(s);
    expect(s.pending).toEqual({ kind: "discard", player: "p1", count: 2 });
    const hand = s.players.p1?.hand ?? [];
    s = act(s, "p1", { type: "discard", cards: hand.slice(0, 2) });
    expect(s.players.p1?.hand).toHaveLength(7);
    expect(s.turn.active).toBe("p2");
  });

  it("damage and end-of-turn effects disappear at cleanup", () => {
    let s = scenario({ step: "main2", p1: { battlefield: ["Forest", { name: "Bear Cub", damage: 1 }], hand: ["Giant Growth"] } });
    const bear = idOf(s, "p1", "battlefield", "Bear Cub");
    s = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Giant Growth"), targets: { t: [bear] } });
    s = passBoth(s);
    expect(chars(s, bear).power).toBe(5);
    s = passUntil(s, (x) => x.turn.active === "p2");
    expect(chars(s, bear).power).toBe(2);
    expect(s.objects[bear]?.damage).toBe(0);
  });
});

describe("immutability", () => {
  it("submit never modifies the received state", () => {
    const s = scenario({ p1: { battlefield: ["Forest", "Forest"], hand: ["Bear Cub"] } });
    const before = JSON.stringify(s);
    const next = act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Bear Cub") });
    expect(JSON.stringify(s)).toBe(before);
    expect(next).not.toBe(s);
    expect(next.stack).toHaveLength(1);
  });
});

describe("autopilot", () => {
  it("passes when there is nothing to do", () => {
    const s = scenario({ p1: { battlefield: ["Forest"] } });
    expect(autopilotDecision(s, "p1", DEFAULT_AUTOPILOT)).toEqual({ type: "pass" });
  });

  it('own turn: always stops in the second main phase, even with nothing to do ("End turn" to press)', () => {
    const main2 = scenario({ step: "main2", p1: { battlefield: ["Forest"] } });
    expect(autopilotDecision(main2, "p1", DEFAULT_AUTOPILOT)).toBeNull();
    // "End turn" requested: we pass.
    expect(autopilotDecision(main2, "p1", { ...DEFAULT_AUTOPILOT, passUntilTurn: main2.turn.number })).toEqual({
      type: "pass",
    });
    // An opponent's turn, nothing to do: we pass.
    const theirs = scenario({ active: "p2", step: "main2", p1: { battlefield: ["Forest"] } });
    theirs.pending = { kind: "priority", player: "p1" };
    expect(autopilotDecision(theirs, "p1", DEFAULT_AUTOPILOT)).toEqual({ type: "pass" });
  });

  it("own attack: stops after the attackers are declared when an instant can be cast, even if the opponent does nothing", () => {
    const run = (hand: string[]) => {
      let s = scenario({ p1: { battlefield: ["Forest", "Bear Cub"], hand } });
      s = attack(s, [idOf(s, "p1", "battlefield", "Bear Cub")]);
      return autopilotDecision(s, "p1", DEFAULT_AUTOPILOT);
    };
    // A combat trick in hand: the player gets priority before blocks.
    expect(run(["Giant Growth"])).toBeNull();
    // Nothing to cast: the autopilot passes.
    expect(run([])).toEqual({ type: "pass" });
  });

  it("stops in the main phase when something can be played", () => {
    const s = scenario({ p1: { hand: ["Forest"] } });
    expect(autopilotDecision(s, "p1", DEFAULT_AUTOPILOT)).toBeNull();
  });

  it("lets its own spell resolve, but stops on an opposing spell if it can respond", () => {
    let s = scenario({
      p1: { battlefield: ["Mountain", "Mountain", "Mountain"], hand: ["Burst Lightning", "Burst Lightning", "Burst Lightning"] },
      p2: { battlefield: ["Forest"], hand: ["Giant Growth"] },
    });
    s = act(s, "p1", { type: "cast", card: idsOf(s, "p1", "hand", "Burst Lightning")[0] as string, targets: { t: ["p2"] } });
    expect(autopilotDecision(s, "p1", DEFAULT_AUTOPILOT)).toEqual({ type: "pass" });
    s = act(s, "p1", { type: "pass" });
    // p2 has no response (Giant Growth without a creature), but the opposing spell is shown to them:
    // the autopilot hands control back (the interface passes by itself after a few seconds).
    expect(autopilotDecision(s, "p2", DEFAULT_AUTOPILOT)).toBeNull();
    // Without that reveal, it passes automatically.
    expect(autopilotDecision(s, "p2", { ...DEFAULT_AUTOPILOT, revealOpponentStack: false })).toEqual({ type: "pass" });
    // "End turn" as a soft pass: an opposing spell hands control back; as a hard pass, we pass too.
    expect(autopilotDecision(s, "p2", { ...DEFAULT_AUTOPILOT, passUntilTurn: s.turn.number })).toBeNull();
    expect(autopilotDecision(s, "p2", { ...DEFAULT_AUTOPILOT, passUntilTurn: s.turn.number, passMode: "hard" })).toEqual({
      type: "pass",
    });
    // Keeping priority: its own spell no longer passes by itself.
    s = act(s, "p2", { type: "pass" });
    s = act(s, "p1", { type: "cast", card: idsOf(s, "p1", "hand", "Burst Lightning")[0] as string, targets: { t: ["p2"] } });
    expect(autopilotDecision(s, "p1", { ...DEFAULT_AUTOPILOT, holdPriority: true })).toBeNull();
  });

  it("trigger order: chosen by the automation, except in full control or when keeping priority", () => {
    const order = (battlefield: string[]) => {
      let s = scenario({ p1: { battlefield: ["Forest", "Forest", ...battlefield], hand: ["Bear Cub"] } });
      s = cast(s, "p1", "Bear Cub");
      s = passBoth(s);
      expect(s.pending?.kind === "choice" && s.pending.request.intent).toBe("triggerOrder");
      return s;
    };
    // Different abilities: the order matters.
    let s = order(["Impact Tremors", "Dazzling Angel"]);
    const suggested = s.pending?.kind === "choice" ? s.pending.request.suggested : [];
    expect(autopilotDecision(s, "p1", DEFAULT_AUTOPILOT)).toEqual({ type: "choose", values: suggested });
    expect(autopilotDecision(s, "p1", { ...DEFAULT_AUTOPILOT, fullControl: true })).toBeNull();
    expect(autopilotDecision(s, "p1", { ...DEFAULT_AUTOPILOT, holdPriority: true })).toBeNull();
    // The same ability twice: the order is irrelevant, chosen even when keeping priority.
    s = order(["Impact Tremors", "Impact Tremors"]);
    expect(autopilotDecision(s, "p1", { ...DEFAULT_AUTOPILOT, holdPriority: true })?.type).toBe("choose");
    expect(autopilotDecision(s, "p1", { ...DEFAULT_AUTOPILOT, fullControl: true })).toBeNull();
  });

  it('"end turn": declares no attacker and passes everything', () => {
    let s = scenario({ p1: { battlefield: ["Bear Cub"], hand: ["Forest"] } });
    const settings = { ...DEFAULT_AUTOPILOT, passUntilTurn: s.turn.number };
    for (let i = 0; i < 50 && s.turn.active === "p1"; i++) {
      const p = s.pending;
      if (!p) break;
      const d = p.player === "p1" ? autopilotDecision(s, "p1", settings) : autopilotDecision(s, "p2", DEFAULT_AUTOPILOT);
      s = act(s, p.player, d ?? { type: "pass" });
    }
    expect(s.turn.active).toBe("p2");
    expect(s.players.p2?.life).toBe(20);
  });
});

describe("undoing a mana tap (Arena style)", () => {
  it("a land tapped for its mana untaps as long as that mana has not been used; no longer after another decision", () => {
    let s = scenario({ p1: { battlefield: ["Mountain", "Mountain"], hand: ["Burst Lightning"] } });
    const [a, b] = idsOf(s, "p1", "battlefield", "Mountain") as [string, string];
    s = act(s, "p1", { type: "tapForMana", source: a, ability: 0 });
    expect(s.players.p1?.manaPool.R).toBe(1);
    s = act(s, "p1", { type: "undoMana", source: a });
    expect(s.objects[a]?.tapped).toBe(false);
    expect(s.players.p1?.manaPool.R).toBe(0);
    s = act(s, "p1", { type: "tapForMana", source: b, ability: 0 });
    s = act(s, "p1", { type: "cast", card: idsOf(s, "p1", "hand", "Burst Lightning")[0] as string, targets: { t: ["p2"] } });
    expect(() => act(s, "p1", { type: "undoMana", source: b })).toThrow();
  });
});
