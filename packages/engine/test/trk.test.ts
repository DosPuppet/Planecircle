/**
 * Star Trek: each handled card is checked against its Oracle text (plan R, lot R7). Face a dilemma, beam me up,
 * strange new worlds, federation, "whenever you attack while creatures you control have total power 8 or greater",
 * Station and Spacecraft, Officers and Borg…
 */
import { describe, expect, it } from "vitest";
import { legalActions } from "../src/legal";
import { chars } from "../src/state";
import type { GameState } from "../src/types";
import {
  act,
  advanceUntil,
  attack,
  cast,
  castable,
  idOf,
  idsOf,
  lands,
  nameOf,
  namesIn,
  pickNamed,
  scenario,
  settle,
  settleNoBlocks,
} from "./helpers";

type S = GameState;
const officers = (s: S, p = "p1") => s.battlefield.filter((id) => nameOf(s, id) === "Officer" && s.objects[id]?.controller === p);
const borgs = (s: S, p = "p1") => s.battlefield.filter((id) => nameOf(s, id) === "Borg" && s.objects[id]?.controller === p);
const dilemmas = (s: S, p = "p1") => s.turnLog.filter((e) => e.e === "dilemma" && "player" in e && e.player === p).length;

describe("Star Trek: mechanics", () => {
  it("face a dilemma: a modal spell as it's cast, a modal triggered ability; not a plain spell (Captain Benjamin Sisko)", () => {
    let s = scenario({
      p1: {
        battlefield: [...lands("Plains", 6), "Captain Benjamin Sisko"],
        hand: ["Command Decision", "Test of Conviction", "Federation Field Medic", "Assembly Specialist"],
        library: lands("Plains", 5),
      },
    });
    s = settle(act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Command Decision"), mode: 1 }));
    expect(dilemmas(s)).toBe(1);
    s = settle(act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Test of Conviction"), mode: 0 }));
    expect(dilemmas(s)).toBe(2);
    // A creature spell (not modal): no dilemma.
    s = settle(cast(s, "p1", "Assembly Specialist"));
    expect(dilemmas(s)).toBe(2);
    // Sisko's end step: one Officer per dilemma.
    s = advanceUntil(s, (x) => x.turn.step === "end" && x.stack.length > 0);
    s = settle(s);
    expect(officers(s)).toHaveLength(2);
  });

  it("face a dilemma: an enters triggered ability with modes is one dilemma (Federation Field Medic)", () => {
    let s = scenario({
      p1: { battlefield: lands("Plains", 4), hand: ["Federation Field Medic"], library: lands("Plains", 3) },
    });
    s = settle(cast(s, "p1", "Federation Field Medic"), (req) => (req.intent === "triggerMode" ? ["1"] : undefined));
    expect(dilemmas(s)).toBe(1);
  });

  it("beam me up: cast from the graveyard for its cost by returning a creature you control, then exiled (Pure Energy)", () => {
    const base = (battlefield: string[]) =>
      scenario({ p1: { battlefield: [...lands("Plains", 3), ...battlefield], graveyard: ["Pure Energy"] } });
    const none = base([]);
    expect(castable(none, "p1", idOf(none, "p1", "graveyard", "Pure Energy"))).toBe(false);
    let s = base(["Vexing Drone", "Assembly Specialist"]);
    const energy = idOf(s, "p1", "graveyard", "Pure Energy");
    expect(castable(s, "p1", energy)).toBe(true);
    const drone = idOf(s, "p1", "battlefield", "Vexing Drone");
    const specialist = idOf(s, "p1", "battlefield", "Assembly Specialist");
    s = settle(act(s, "p1", { type: "cast", card: energy, targets: { t: [specialist] } }), (req, _p, cur) =>
      req.type === "pick" && req.options.includes(drone) ? [drone] : pickNamed(cur, req, "Vexing Drone"),
    );
    // A creature returned to hand, two counters on the target, the card exiled.
    expect(namesIn(s, s.players.p1?.hand)).toEqual(["Vexing Drone"]);
    expect(s.objects[specialist]?.counters["+1/+1"]).toBe(2);
    expect(s.exile.some((id) => nameOf(s, id) === "Pure Energy")).toBe(true);
    expect(s.players.p1?.graveyard).toHaveLength(0);
  });

  it("strange new worlds: one Officer per differently named land, two Plains count once (Excalbian Gamemaster)", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Plains", 4), ...lands("Island", 2), "Vulcan"], hand: ["Excalbian Gamemaster"] },
    });
    s = settle(cast(s, "p1", "Excalbian Gamemaster"));
    expect(officers(s)).toHaveLength(3);
  });

  it("federation: creature types among non-Borg creatures, a Borg ignored even with other types (Saavik)", () => {
    const run = (battlefield: string[]) => {
      let s = scenario({
        active: "p2",
        p1: { battlefield: [...lands("Plains", 5), ...battlefield], hand: ["Saavik, Stoic Student"] },
        p2: { battlefield: ["Serra Angel"] },
      });
      const angel = idOf(s, "p2", "battlefield", "Serra Angel");
      s = advanceUntil(s, (x) => x.pending?.kind === "declareAttackers");
      s = act(s, "p2", { type: "declareAttackers", attackers: [{ id: angel, defender: "p1" }] });
      s = advanceUntil(s, (x) => x.pending?.kind === "priority" && x.pending.player === "p1");
      s = settle(cast(s, "p1", "Saavik, Stoic Student"), (req) =>
        req.type === "pick" && req.options.includes(angel) ? [angel] : undefined,
      );
      return s.objects[angel]?.damage ?? (idsOf(s, "p2", "graveyard", "Serra Angel").length ? "dead" : 0);
    };
    // Saavik alone: Vulcan, Advisor.
    expect(run([])).toBe(2);
    // With Bear Cub (Bear) and a Borg (not counted): Vulcan, Advisor, Bear.
    expect(run(["Bear Cub", "Command Subadjunct"])).toBe(3);
    // Hologram Janeway (Illusion Officer), Sulu (Human Pilot): six types kill the 4/4.
    expect(run(["Hologram Janeway", "Sulu, Space Swashbuckler"])).toBe("dead");
  });

  it("total power 8 or greater as attackers are declared (Tactical Officer)", () => {
    const run = (others: string[]) => {
      let s = scenario({ p1: { battlefield: ["Tactical Officer", ...others] } });
      const officer = idOf(s, "p1", "battlefield", "Tactical Officer");
      s = attack(s, [officer]);
      s = settleNoBlocks(s);
      return { counters: s.objects[officer]?.counters["+1/+1"] ?? 0, tapped: s.objects[officer]?.tapped };
    };
    // 2 + 4 + 3 = 9 (the creatures that don't attack count too): a counter and it untaps.
    expect(run(["Serra Angel", "Miles O'Brien, Transporter Ops"])).toEqual({ counters: 1, tapped: false });
    // 2 + 4 = 6: nothing.
    expect(run(["Serra Angel"])).toEqual({ counters: 0, tapped: true });
  });
});

describe("Star Trek: white", () => {
  it("70,000 Light-Years from Home: exiles a creature or Spacecraft; its controller may search for a basic land", () => {
    let s = scenario({
      p1: { battlefield: lands("Plains", 2), hand: ["70,000 Light-Years from Home"] },
      p2: { battlefield: ["Bear Cub"], library: ["Swamp", "Opt"] },
    });
    const sehlat = idOf(s, "p2", "battlefield", "Bear Cub");
    s = settle(cast(s, "p1", "70,000 Light-Years from Home", { targets: { t: [sehlat] } }), (req) =>
      req.intent === "may" ? [1] : undefined,
    );
    expect(s.exile.some((id) => nameOf(s, id) === "Bear Cub")).toBe(true);
    expect(namesIn(s, s.players.p2?.hand)).toEqual(["Swamp"]);
  });

  it("Andromedan Automatons: any number of cards named Andromedan Automatons", () => {
    let s = scenario({
      p1: {
        battlefield: lands("Plains", 3),
        hand: ["Andromedan Automatons"],
        library: ["Andromedan Automatons", "Plains", "Andromedan Automatons"],
      },
    });
    s = settle(cast(s, "p1", "Andromedan Automatons"), (req) =>
      req.intent === "may" ? [1] : req.type === "pick" && req.intent === "search" ? req.options : undefined,
    );
    expect(namesIn(s, s.players.p1?.hand)).toEqual(["Andromedan Automatons", "Andromedan Automatons"]);
  });

  it("Conquest Mission: a quest counter and a Borg per nontoken artifact; two Borg at six counters", () => {
    let s = scenario({
      p1: {
        battlefield: [...lands("Plains", 4), { name: "Conquest Mission", counters: { quest: 5 } }],
        hand: ["Assembly Specialist"],
      },
    });
    s = settle(cast(s, "p1", "Assembly Specialist"));
    // The Specialist's own Borg (a token: no quest counter) and two from the sixth counter.
    expect(borgs(s)).toHaveLength(3);
    expect(s.objects[idOf(s, "p1", "battlefield", "Conquest Mission")]?.counters.quest).toBe(6);
  });

  it("Deanna Troi: your other creatures enter with an additional +1/+1 counter", () => {
    let s = scenario({ p1: { battlefield: [...lands("Plains", 2), "Deanna Troi, Psychic Counsel"], hand: ["Vexing Drone"] } });
    s = settle(cast(s, "p1", "Vexing Drone"));
    expect(s.objects[idOf(s, "p1", "battlefield", "Vexing Drone")]?.counters["+1/+1"]).toBe(1);
  });

  it("Captain Jean-Luc Picard: other creatures +1/+1; a creature or Spacecraft spell gives an Officer", () => {
    let s = scenario({ p1: { battlefield: [...lands("Plains", 2), "Captain Jean-Luc Picard"], hand: ["Vexing Drone"] } });
    s = settle(cast(s, "p1", "Vexing Drone"));
    const [officer] = officers(s);
    expect(officer).toBeDefined();
    expect(chars(s, officer as string).power).toBe(2);
    expect(chars(s, idOf(s, "p1", "battlefield", "Vexing Drone")).power).toBe(3);
  });

  it("Captain Jean-Luc Picard: tap seven Officers for a Spacecraft with seven charge counters", () => {
    let s = scenario({
      p1: {
        battlefield: ["Captain Jean-Luc Picard", ...Array(6).fill("Tactical Officer")],
        library: ["Oberth-Class Starship", "Plains"],
      },
    });
    const picard = idOf(s, "p1", "battlefield", "Captain Jean-Luc Picard");
    const a = legalActions(s, "p1").find((x) => x.type === "activate" && x.source === picard);
    expect(a?.type).toBe("activate");
    if (a?.type !== "activate") return;
    s = settle(act(s, "p1", { type: "activate", source: picard, ability: a.ability }));
    const ship = idOf(s, "p1", "battlefield", "Oberth-Class Starship");
    expect(s.objects[ship]?.counters.charge).toBe(7);
    // 7 charge counters: an artifact creature with flying.
    expect(chars(s, ship).types).toContain("Creature");
    expect(chars(s, ship).keywords).toContain("flying");
  });

  it("Malfunctioning Holodeck: exiles a nonland permanent until it leaves", () => {
    let s = scenario({
      p1: { battlefield: lands("Plains", 3), hand: ["Malfunctioning Holodeck"] },
      p2: { battlefield: ["Bear Cub"] },
    });
    s = settle(cast(s, "p1", "Malfunctioning Holodeck"));
    expect(s.exile.some((id) => nameOf(s, id) === "Bear Cub")).toBe(true);
  });

  it("The Measure of a Man: I exiles, II investigates, III returns the card and gains 2 life", () => {
    let s = scenario({
      p1: { battlefield: lands("Plains", 3), hand: ["The Measure of a Man"], library: lands("Plains", 6) },
      p2: { battlefield: ["Bear Cub"] },
    });
    s = settle(cast(s, "p1", "The Measure of a Man"));
    expect(s.exile.some((id) => nameOf(s, id) === "Bear Cub")).toBe(true);
    s = settle(advanceUntil(s, (x) => x.turn.active === "p1" && x.turn.step === "main1" && x.turn.number > 3));
    expect(s.battlefield.some((id) => nameOf(s, id) === "Clue")).toBe(true);
    s = settle(advanceUntil(s, (x) => x.turn.active === "p1" && x.turn.step === "main1" && x.turn.number > 5));
    expect(idsOf(s, "p2", "battlefield", "Bear Cub")).toHaveLength(1);
    expect(s.players.p1?.life).toBe(22);
  });

  it("Miles O'Brien: returns a creature of yours; at the end step, draws if a permanent returned to your hand", () => {
    let s = scenario({
      p1: {
        battlefield: [...lands("Plains", 3), "Vexing Drone"],
        hand: ["Miles O'Brien, Transporter Ops"],
        library: lands("Plains", 3),
      },
    });
    const drone = idOf(s, "p1", "battlefield", "Vexing Drone");
    s = settle(cast(s, "p1", "Miles O'Brien, Transporter Ops"), (req) =>
      req.type === "pick" && req.options.includes(drone) ? [drone] : undefined,
    );
    expect(namesIn(s, s.players.p1?.hand)).toEqual(["Vexing Drone"]);
    s = settle(advanceUntil(s, (x) => x.turn.step === "end" && x.stack.length > 0));
    expect(s.players.p1?.hand).toHaveLength(2);
  });

  it("The Needs of the Many: sacrifice a creature; your creatures hexproof and indestructible, no damage to you", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Plains", 2), "Vexing Drone", "Bear Cub"], hand: ["The Needs of the Many"] },
    });
    const drone = idOf(s, "p1", "battlefield", "Vexing Drone");
    s = settle(cast(s, "p1", "The Needs of the Many", { sacrifice: [drone] }));
    const sehlat = idOf(s, "p1", "battlefield", "Bear Cub");
    expect(chars(s, sehlat).keywords).toEqual(expect.arrayContaining(["hexproof", "indestructible"]));
    expect(s.exile.some((id) => nameOf(s, id) === "The Needs of the Many")).toBe(true);
    expect(idsOf(s, "p1", "graveyard", "Vexing Drone")).toHaveLength(1);
  });

  it("Troubling Tribbles: can't block; a token copy at each upkeep", () => {
    let s = scenario({ active: "p2", p1: { battlefield: ["Troubling Tribbles"] } });
    s = settle(advanceUntil(s, (x) => x.turn.active === "p1" && x.turn.step === "main1"));
    expect(idsOf(s, "p1", "battlefield", "Troubling Tribbles")).toHaveLength(2);
    expect(chars(s, idOf(s, "p1", "battlefield", "Troubling Tribbles")).keywords).toContain("cantBlock");
  });

  it("Pet Sehlat: can't attack alone, but blocks alone", () => {
    let s = scenario({ p1: { battlefield: ["Pet Sehlat", "Bear Cub"] } });
    const sehlat = idOf(s, "p1", "battlefield", "Pet Sehlat");
    const cub = idOf(s, "p1", "battlefield", "Bear Cub");
    s = advanceUntil(s, (x) => x.pending?.kind === "declareAttackers");
    expect(() => act(s, "p1", { type: "declareAttackers", attackers: [{ id: sehlat, defender: "p2" }] })).toThrow(/alone/);
    const both = act(s, "p1", {
      type: "declareAttackers",
      attackers: [
        { id: sehlat, defender: "p2" },
        { id: cub, defender: "p2" },
      ],
    });
    expect(both.combat?.attackers).toHaveLength(2);
    // Blocking alone is allowed.
    let t = scenario({ active: "p2", p1: { battlefield: ["Pet Sehlat"] }, p2: { battlefield: ["Bear Cub"] } });
    const bear = idOf(t, "p2", "battlefield", "Bear Cub");
    t = advanceUntil(t, (x) => x.pending?.kind === "declareAttackers");
    t = act(t, "p2", { type: "declareAttackers", attackers: [{ id: bear, defender: "p1" }] });
    t = advanceUntil(t, (x) => x.pending?.kind === "declareBlockers");
    const blocked = act(t, "p1", {
      type: "declareBlockers",
      blocks: [{ blocker: idOf(t, "p1", "battlefield", "Pet Sehlat"), attacker: bear }],
    });
    expect(blocked.combat?.blockers).toHaveLength(1);
  });

  it("Brad Boimler: becoming tapped, one more counter of each kind this turn", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Plains", 1), "Brad Boimler, Eager Ensign"], hand: ["Emergency Medical Hologram"] },
    });
    const brad = idOf(s, "p1", "battlefield", "Brad Boimler, Eager Ensign");
    s = attack(s, [brad]);
    s = settleNoBlocks(s);
    s = advanceUntil(s, (x) => x.turn.step === "main2");
    s = settle(cast(s, "p1", "Emergency Medical Hologram", { targets: { t: [brad] } }), (req) =>
      req.type === "pick" && req.options.includes(brad) ? [brad] : undefined,
    );
    expect(s.objects[brad]?.counters["+1/+1"]).toBe(2);
  });
});
