/**
 * Star Trek: each handled card is checked against its Oracle text (plan R, lot R7). Face a dilemma, beam me up,
 * strange new worlds, federation, "whenever you attack while creatures you control have total power 8 or greater",
 * Station and Spacecraft, Officers and Borg…
 */
import { describe, expect, it } from "vitest";
import { legalActions } from "../src/legal";
import { chars } from "../src/state";
import type { ChoiceRequest, GameState } from "../src/types";
import {
  act,
  advanceUntil,
  attack,
  cast,
  castable,
  castNowOf,
  idOf,
  idsOf,
  lands,
  nameOf,
  namesIn,
  pickNamed,
  scenario,
  settle,
  settleNoBlocks,
  untilCastNow,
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

describe("Star Trek: blue", () => {
  it("Melkotian Adjudicator and Jett Reno: a +1/+1 counter whenever you face a dilemma", () => {
    let s = scenario({
      p1: {
        battlefield: [...lands("Island", 3), "Melkotian Adjudicator", "Jett Reno, Problem Solver"],
        hand: ["Test of Priorities", "Opt"],
        library: lands("Island", 5),
      },
    });
    s = settle(act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Test of Priorities"), mode: 0 }));
    s = settle(cast(s, "p1", "Opt"));
    expect(s.objects[idOf(s, "p1", "battlefield", "Melkotian Adjudicator")]?.counters["+1/+1"]).toBe(1);
    expect(s.objects[idOf(s, "p1", "battlefield", "Jett Reno, Problem Solver")]?.counters["+1/+1"]).toBe(1);
  });

  it("Jett Reno: becoming tapped surveils 1, or draws with power 4 or greater", () => {
    const run = (counters: number) => {
      let s = scenario({
        p1: {
          battlefield: [{ name: "Jett Reno, Problem Solver", counters: { "+1/+1": counters } }],
          library: lands("Island", 5),
        },
      });
      s = attack(s, [idOf(s, "p1", "battlefield", "Jett Reno, Problem Solver")]);
      s = settleNoBlocks(s);
      return s.players.p1?.hand.length ?? 0;
    };
    expect(run(0)).toBe(0);
    expect(run(3)).toBe(1);
  });

  it("Mr. Spock: each card drawn becomes two", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Island", 1), "Mr. Spock, Science Officer"], hand: ["Opt"], library: lands("Island", 6) },
    });
    s = settle(cast(s, "p1", "Opt"));
    expect(s.players.p1?.hand).toHaveLength(2);
  });

  it("Lt. Cmdr. Geordi La Forge: station puts twice as many charge counters", () => {
    let s = scenario({
      p1: { battlefield: ["Lt. Cmdr. Geordi La Forge", "Suurok-Class Science Vessel", "Bear Cub"] },
    });
    const ship = idOf(s, "p1", "battlefield", "Suurok-Class Science Vessel");
    const a = legalActions(s, "p1").find((x) => x.type === "activate" && x.source === ship);
    if (a?.type !== "activate") throw new Error("no station");
    s = settle(
      act(s, "p1", { type: "activate", source: ship, ability: a.ability, tap: [idOf(s, "p1", "battlefield", "Bear Cub")] }),
    );
    // Bear Cub's power 2, doubled: 4 charge counters.
    expect(s.objects[ship]?.counters.charge).toBe(4);
  });

  it("Kobayashi Maru Scenario: a mode not chosen before at each upkeep; the last one loses the game", () => {
    let s = scenario({ active: "p2", p1: { battlefield: ["Kobayashi Maru Scenario"], library: lands("Island", 12) } });
    const upkeep = (cur: S, answer: string) =>
      settle(
        advanceUntil(cur, (x) => x.turn.active === "p1" && x.turn.step === "upkeep" && x.pending?.kind === "choice"),
        (req) => (req.intent === "triggerMode" ? [answer] : undefined),
      );
    s = upkeep(s, "2");
    expect(officers(s)).toHaveLength(2);
    s = upkeep(s, "1");
    s = upkeep(s, "0");
    // Only Abandon Ship is left.
    s = settle(advanceUntil(s, (x) => x.turn.active === "p1" && x.turn.step === "draw" && x.turn.number > 9));
    expect(s.over).toBe(true);
    expect(s.winner).toBe("p2");
  });

  it("Highly Illogical: mana value 2 or less; kicked, any spell", () => {
    const run = (kicked: boolean, spell: string) => {
      let s = scenario({
        active: "p2",
        p1: { battlefield: lands("Island", 4), hand: ["Highly Illogical"] },
        p2: { battlefield: [...lands("Mountain", 5), "Forest"], hand: [spell] },
      });
      s = act(s, "p2", { type: "cast", card: idOf(s, "p2", "hand", spell) });
      s = advanceUntil(s, (x) => x.pending?.kind === "priority" && x.pending.player === "p1");
      const item = s.stack[0]?.id as string;
      s = settle(
        cast(s, "p1", "Highly Illogical", { kicked, mode: kicked ? 1 : 0, targets: kicked ? { k: [item] } : { t: [item] } }),
      );
      return idsOf(s, "p2", "graveyard", spell).length ? "countered" : "resolved";
    };
    expect(run(false, "Llanowar Elves")).toBe("countered");
    expect(run(true, "Fire Elemental")).toBe("countered");
    // Unkicked, a spell with mana value 5 isn't a legal target.
    expect(() => run(false, "Fire Elemental")).toThrow();
  });

  it("Cloak and Phaser: costs {1} less per differently named land", () => {
    const s = scenario({
      p1: { battlefield: [...lands("Island", 3), "Swamp", "Plains"], hand: ["Cloak and Phaser"] },
    });
    // {8}{U} - 3 names = {5}{U}: five lands are not enough.
    expect(castable(s, "p1", idOf(s, "p1", "hand", "Cloak and Phaser"))).toBe(false);
    const t = scenario({
      p1: { battlefield: [...lands("Island", 2), "Swamp", "Plains", "Mountain", "Forest"], hand: ["Cloak and Phaser"] },
    });
    // {8}{U} - 5 names = {3}{U}: six lands are enough.
    expect(castable(t, "p1", idOf(t, "p1", "hand", "Cloak and Phaser"))).toBe(true);
  });

  it("Romulan Bird-of-Prey: hexproof and charge counters while it isn't a creature", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Island", 1), "Romulan Bird-of-Prey"], hand: ["Opt"], library: lands("Island", 3) },
    });
    const ship = idOf(s, "p1", "battlefield", "Romulan Bird-of-Prey");
    expect(chars(s, ship).keywords).toContain("hexproof");
    s = settle(cast(s, "p1", "Opt"));
    expect(s.objects[ship]?.counters.charge).toBe(2);
  });

  it("Nyota Uhura: a number from 0 to 10; an opponent's spell of that mana value draws a card", () => {
    let s = scenario({
      p1: { battlefield: lands("Island", 3), hand: ["Nyota Uhura, Communications"], library: lands("Island", 3) },
    });
    s = settle(cast(s, "p1", "Nyota Uhura, Communications"), (req) =>
      req.type === "pick" && req.options.includes("0") ? ["1"] : undefined,
    );
    let t = scenario({
      active: "p2",
      p1: { battlefield: [{ name: "Nyota Uhura, Communications" }], library: lands("Island", 3) },
      p2: { battlefield: lands("Island", 2), hand: ["Opt"] },
    });
    const nyota = idOf(t, "p1", "battlefield", "Nyota Uhura, Communications");
    t.objects[nyota] = { ...(t.objects[nyota] as NonNullable<S["objects"][string]>), chosen: { number: 1 } };
    t = settle(cast(t, "p2", "Opt"));
    expect(t.players.p1?.hand).toHaveLength(1);
    expect(s.objects[idOf(s, "p1", "battlefield", "Nyota Uhura, Communications")]?.chosen?.number).toBe(1);
  });

  it("Wesley Crusher: choose two modes as it enters", () => {
    let s = scenario({
      p1: { battlefield: lands("Island", 4), hand: ["Wesley Crusher, Starfleet Cadet"], library: lands("Island", 3) },
      p2: { battlefield: ["Llanowar Elves"], library: lands("Forest", 3) },
    });
    const elves = idOf(s, "p2", "battlefield", "Llanowar Elves");
    s = settle(cast(s, "p1", "Wesley Crusher, Starfleet Cadet"), (req, _p, cur) => {
      if (req.intent === "triggerMode") {
        const two =
          req.type === "pick"
            ? req.options.find((o) => req.labels?.[o]?.includes("mana value 2") && req.labels?.[o]?.includes("draws two"))
            : undefined;
        return two ? [two] : undefined;
      }
      if (req.type === "pick" && req.options.includes(elves)) return [elves];
      if (req.type === "pick" && req.options.includes("p1")) return ["p1"];
      return pickNamed(cur, req, "Island");
    });
    expect(namesIn(s, s.players.p2?.hand)).toEqual(["Llanowar Elves"]);
    expect(s.players.p1?.graveyard.length).toBe(2);
    expect(dilemmas(s)).toBe(1);
  });

  it("Zefram Cochrane: your Spacecraft enter with two more charge counters", () => {
    let s = scenario({
      p1: {
        battlefield: [...lands("Island", 3), "Zefram Cochrane, Warp Pioneer"],
        hand: ["Suurok-Class Science Vessel"],
        library: lands("Island", 3),
      },
    });
    s = settle(cast(s, "p1", "Suurok-Class Science Vessel"));
    expect(s.objects[idOf(s, "p1", "battlefield", "Suurok-Class Science Vessel")]?.counters.charge).toBe(2);
  });

  it("Zefram Cochrane: once each turn, an artifact spell from the top of your library", () => {
    const s = scenario({
      p1: {
        battlefield: [...lands("Island", 8), "Zefram Cochrane, Warp Pioneer"],
        library: ["Enterprise NX-01", "Enterprise NX-01"],
      },
    });
    const top = s.players.p1?.library[0] as string;
    expect(castable(s, "p1", top)).toBe(true);
    const after = settle(act(s, "p1", { type: "cast", card: top }));
    const next = after.players.p1?.library[0] as string;
    expect(nameOf(after, next)).toBe("Enterprise NX-01");
    expect(castable(after, "p1", next)).toBe(false);
  });

  it("Lieutenant Commander Data: counters for noncreature spells; remove three counters to draw", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Island", 2), "Lieutenant Commander Data"], hand: ["Opt"], library: lands("Island", 5) },
    });
    const data = idOf(s, "p1", "battlefield", "Lieutenant Commander Data");
    s = settle(cast(s, "p1", "Opt"));
    expect(s.objects[data]?.counters["+1/+1"]).toBe(1);
    s.objects[data] = { ...(s.objects[data] as NonNullable<S["objects"][string]>), counters: { "+1/+1": 3 } };
    const a = legalActions(s, "p1").find((x) => x.type === "activate" && x.source === data);
    if (a?.type !== "activate") throw new Error("no ability");
    const hand = s.players.p1?.hand.length ?? 0;
    s = settle(act(s, "p1", { type: "activate", source: data, ability: a.ability }));
    expect(s.players.p1?.hand.length).toBe(hand + 1);
    expect(s.objects[data]?.counters["+1/+1"] ?? 0).toBe(0);
  });

  it("The Caretaker: at the end step after a dilemma, casts the opponent's next nonland card for free", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Island", 2), "The Caretaker"], hand: ["Test of Priorities"], library: lands("Island", 5) },
      p2: { library: ["Forest", "Llanowar Elves", "Forest"] },
    });
    s = settle(act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Test of Priorities"), mode: 0 }));
    s = advanceUntil(s, (x) => !!castNowOf(x));
    const offered = castNowOf(s)?.cards ?? [];
    expect(namesIn(s, offered)).toEqual(["Llanowar Elves"]);
    s = settle(act(s, "p1", { type: "cast", card: offered[0] as string }));
    expect(idsOf(s, "p1", "battlefield", "Llanowar Elves")).toHaveLength(1);
    // Without a dilemma, nothing.
    let t = scenario({
      p1: { battlefield: [...lands("Island", 2), "The Caretaker"], hand: ["Opt"], library: lands("Island", 5) },
      p2: { library: ["Forest", "Llanowar Elves", "Forest"] },
    });
    t = settle(cast(t, "p1", "Opt"));
    t = advanceUntil(t, (x) => x.turn.active === "p2");
    expect(t.players.p2?.library).toHaveLength(3);
  });

  it("Marooned: the enchanted creature doesn't untap and can't be beamed up", () => {
    let s = scenario({
      p1: {
        battlefield: [...lands("Island", 1), ...lands("Plains", 3), "Vexing Drone"],
        hand: ["Marooned"],
        graveyard: ["Pure Energy"],
      },
    });
    const drone = idOf(s, "p1", "battlefield", "Vexing Drone");
    const energy = idOf(s, "p1", "graveyard", "Pure Energy");
    expect(castable(s, "p1", energy)).toBe(true);
    s = settle(cast(s, "p1", "Marooned", { targets: { enchant: [drone] } }), (req) => (req.intent === "may" ? [0] : undefined));
    expect(idsOf(s, "p1", "battlefield", "Marooned")).toHaveLength(1);
    // The only creature can't be returned: beam me up is no longer possible.
    expect(castable(s, "p1", energy)).toBe(false);
    expect(chars(s, drone).keywords).toContain("cantBeBeamedUp");
  });
});

describe("Star Trek: black", () => {
  it("Death Is Irrelevant: assimilates a creature card from a graveyard (a Borg artifact creature with a +1/+1 counter)", () => {
    let s = scenario({ p1: { battlefield: ["Death Is Irrelevant"] }, p2: { graveyard: ["Llanowar Elves"] } });
    s = settle(advanceUntil(s, (x) => x.turn.step === "end" && x.stack.length > 0));
    const elves = idOf(s, "p1", "battlefield", "Llanowar Elves");
    expect(s.objects[elves]?.controller).toBe("p1");
    expect(s.objects[elves]?.counters["+1/+1"]).toBe(1);
    const c = chars(s, elves);
    expect(c.types).toEqual(expect.arrayContaining(["Artifact", "Creature"]));
    expect(c.subtypes).toEqual(["Borg"]);
    // Artifact creatures you control have indestructible.
    expect(c.keywords).toContain("indestructible");
  });

  it("The Destruction of Praxis: -X/-X for differently named lands; two Klingon Warriors at six", () => {
    const run = (names: string[]) => {
      let s = scenario({
        p1: { battlefield: [...lands("Swamp", 5), ...names], hand: ["The Destruction of Praxis"] },
        p2: { battlefield: ["Fire Elemental"] },
      });
      s = settle(cast(s, "p1", "The Destruction of Praxis"));
      return {
        elemental: idsOf(s, "p2", "battlefield", "Fire Elemental").length,
        klingons: s.battlefield.filter((id) => nameOf(s, id) === "Klingon Warrior").length,
      };
    };
    // Swamp, Plains, Island: -3/-3, the 5/4 survives.
    expect(run(["Plains", "Island"])).toEqual({ elemental: 1, klingons: 0 });
    // Six names: dead, and two Klingon Warriors (2/1: they die too? created after the -X/-X, they stay).
    expect(run(["Plains", "Island", "Mountain", "Forest", "Wastes"])).toEqual({ elemental: 0, klingons: 2 });
  });

  it("Elim Garak: a dilemma drains 2; Gabriel Lorca returns from the graveyard for {B}", () => {
    let s = scenario({
      p1: {
        battlefield: [...lands("Swamp", 4), "Elim Garak, Simple Tailor"],
        hand: ["Test of Loyalty"],
        graveyard: ["Gabriel Lorca, Mirror Menace", "Llanowar Elves"],
        library: lands("Swamp", 3),
      },
    });
    const elves = idOf(s, "p1", "graveyard", "Llanowar Elves");
    s = settle(
      act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Test of Loyalty"), mode: 1, targets: { g: [elves] } }),
      (req) => (req.intent === "may" ? [1] : undefined),
    );
    expect(s.players.p1?.life).toBe(22);
    expect(s.players.p2?.life).toBe(18);
    expect(namesIn(s, s.players.p1?.hand).sort()).toEqual(["Gabriel Lorca, Mirror Menace", "Llanowar Elves"]);
  });

  it("Georgiou: doesn't lose at 0 life; at 0 or less after the end step, ten Officers", () => {
    let s = scenario({ p1: { life: 2, battlefield: ["Georgiou, Terran Emperor"], library: lands("Swamp", 3) } });
    s = settle(advanceUntil(s, (x) => x.turn.step === "end" && x.stack.length > 0));
    expect(s.over).toBeFalsy();
    expect(s.players.p1?.life).toBe(-1);
    expect(officers(s)).toHaveLength(10);
  });

  it("Gul Dukat: each opponent loses again the life lost this turn, you gain it", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Mountain", 1), "Gul Dukat, Colonial Prefect"], hand: ["Burst Lightning"] },
    });
    s = settle(cast(s, "p1", "Burst Lightning", { targets: { t: ["p2"] } }));
    s = settle(advanceUntil(s, (x) => x.turn.step === "end" && x.stack.length > 0));
    expect(s.players.p2?.life).toBe(16);
    expect(s.players.p1?.life).toBe(22);
  });

  it("Blastoneuron: a hasty token copy of a creature card, sacrificed at the end step; cards leaving the graveyard drain 1", () => {
    let s = scenario({ p1: { battlefield: lands("Swamp", 4), hand: ["Blastoneuron"], graveyard: ["Llanowar Elves"] } });
    s = settle(cast(s, "p1", "Blastoneuron"));
    const token = s.battlefield.find((id) => nameOf(s, id) === "Llanowar Elves" && s.objects[id]?.isToken) as string;
    expect(chars(s, token).keywords).toContain("haste");
    expect(s.players.p2?.life).toBe(19);
    expect(s.players.p1?.life).toBe(21);
    s = settle(advanceUntil(s, (x) => x.turn.active === "p2"));
    expect(s.battlefield.some((id) => nameOf(s, id) === "Llanowar Elves")).toBe(false);
  });

  it("Eject the Warp Core: -2/-2, or -6/-6 by sacrificing an artifact or creature", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Swamp", 2), "Tenacious Drone"], hand: ["Eject the Warp Core"] },
      p2: { battlefield: ["Fire Elemental"] },
    });
    const fire = idOf(s, "p2", "battlefield", "Fire Elemental");
    s = settle(
      cast(s, "p1", "Eject the Warp Core", {
        kicked: true,
        sacrifice: [idOf(s, "p1", "battlefield", "Tenacious Drone")],
        targets: { t: [fire] },
      }),
    );
    expect(idsOf(s, "p2", "graveyard", "Fire Elemental")).toHaveLength(1);
    // The Drone's death: a Borg.
    expect(borgs(s)).toHaveLength(1);
  });

  it("Collective Drone and Grand Nagus Zek: power from artifact creatures, +1/+1 per Treasure", () => {
    let s = scenario({ p1: { battlefield: ["Collective Drone", "Tenacious Drone", "Grand Nagus Zek"] } });
    expect(chars(s, idOf(s, "p1", "battlefield", "Collective Drone")).power).toBe(2);
    const zek = idOf(s, "p1", "battlefield", "Grand Nagus Zek");
    expect(chars(s, zek).power).toBe(1);
    s = settle(act(s, "p1", { type: "pass" }));
    const t = scenario({
      p1: {
        battlefield: [...lands("Mountain", 2), "Grand Nagus Zek", "Llanowar Elves", "Bear Cub"],
        hand: ["Burst Lightning", "Shock"],
      },
    });
    let u = settle(cast(t, "p1", "Burst Lightning", { targets: { t: [idOf(t, "p1", "battlefield", "Llanowar Elves")] } }));
    expect(chars(u, idOf(u, "p1", "battlefield", "Grand Nagus Zek")).power).toBe(2);
    u = settle(cast(u, "p1", "Shock", { targets: { t: [idOf(u, "p1", "battlefield", "Bear Cub")] } }));
    // Once each turn: still a single Treasure.
    expect(u.battlefield.filter((id) => nameOf(u, id) === "Treasure")).toHaveLength(1);
  });

  it("Assault Drone: only artifact creatures get +1/+0 (not the other creatures)", () => {
    const s = scenario({ p1: { battlefield: ["Assault Drone", "Tenacious Drone", "Bear Cub"] } });
    expect(chars(s, idOf(s, "p1", "battlefield", "Tenacious Drone")).power).toBe(3);
    expect(chars(s, idOf(s, "p1", "battlefield", "Bear Cub")).power).toBe(2);
  });

  it("Overflow Submatrix and Storied Veteran: from the graveyard with a finality counter", () => {
    const s = scenario({
      p1: {
        battlefield: [...lands("Swamp", 6), "Overflow Submatrix"],
        graveyard: ["Tenacious Drone", "Assault Drone", "Storied Veteran"],
      },
    });
    const drone = idOf(s, "p1", "graveyard", "Tenacious Drone");
    expect(castable(s, "p1", drone)).toBe(true);
    let t = settle(act(s, "p1", { type: "cast", card: drone }));
    const cast1 = idOf(t, "p1", "battlefield", "Tenacious Drone");
    expect(t.objects[cast1]?.counters.finality).toBe(1);
    // Once each turn.
    expect(castable(t, "p1", idOf(t, "p1", "graveyard", "Assault Drone"))).toBe(false);
    const vet = idOf(t, "p1", "graveyard", "Storied Veteran");
    t = settle(act(t, "p1", { type: "cast", card: vet }));
    expect(t.objects[idOf(t, "p1", "battlefield", "Storied Veteran")]?.counters.finality).toBe(1);
  });

  it("Salt Vampire: the opponent exiles the chosen nonland card, then draws", () => {
    let s = scenario({
      p1: { battlefield: lands("Swamp", 2), hand: ["Salt Vampire"] },
      p2: { hand: ["Bear Cub", "Forest"], library: lands("Forest", 2) },
    });
    s = settle(cast(s, "p1", "Salt Vampire"), (req, _p, cur) => pickNamed(cur, req, "Bear Cub"));
    expect(s.exile.some((id) => nameOf(s, id) === "Bear Cub")).toBe(true);
    expect(namesIn(s, s.players.p2?.hand).sort()).toEqual(["Forest", "Forest"]);
  });

  it("Tell Me What You See: an opponent who refuses loses 4 life", () => {
    let s = scenario({ p1: { battlefield: lands("Swamp", 2), hand: ["Tell Me What You See"], library: lands("Swamp", 3) } });
    s = settle(cast(s, "p1", "Tell Me What You See"), (req, p) => (req.intent === "may" && p === "p2" ? [0] : undefined));
    expect(s.players.p2?.life).toBe(16);
    expect(s.players.p1?.hand).toHaveLength(0);
  });

  it("De-evolve: -4/-0, can't block, a Salamander", () => {
    let s = scenario({ p1: { battlefield: lands("Swamp", 2), hand: ["De-evolve"] }, p2: { battlefield: ["Fire Elemental"] } });
    const fire = idOf(s, "p2", "battlefield", "Fire Elemental");
    s = settle(cast(s, "p1", "De-evolve", { targets: { enchant: [fire] } }));
    const c = chars(s, fire);
    expect(c.power).toBe(1);
    expect(c.subtypes).toEqual(["Salamander"]);
    expect(c.keywords).toContain("cantBlock");
  });
});

describe("Star Trek: red", () => {
  it("Captain James T. Kirk: one mode; with no cards in hand, one or more", () => {
    const modes = (hand: string[]) => {
      const s = advanceUntil(
        cast(
          scenario({ p1: { battlefield: lands("Mountain", 3), hand: ["Captain James T. Kirk", ...hand] } }),
          "p1",
          "Captain James T. Kirk",
        ),
        (x) => x.pending?.kind === "choice" && x.pending.request.intent === "triggerMode",
      );
      const req = s.pending?.kind === "choice" ? s.pending.request : undefined;
      return req?.type === "pick" ? req.options.length : 0;
    };
    expect(modes(["Mountain"])).toBe(3);
    expect(modes([])).toBe(7);
  });

  it("Captain Michael Burnham: landfall deals 1 damage; the second resolution this turn adds a counter", () => {
    let s = scenario({
      p1: { battlefield: ["Captain Michael Burnham", ...lands("Forest", 2)], hand: ["Mountain"], library: ["Mountain"] },
    });
    s = settle(act(s, "p1", { type: "playLand", card: idOf(s, "p1", "hand", "Mountain") }));
    const burnham = idOf(s, "p1", "battlefield", "Captain Michael Burnham");
    expect(s.players.p2?.life).toBe(19);
    expect(s.objects[burnham]?.counters["+1/+1"] ?? 0).toBe(0);
  });

  it("Beckett Mariner: a promotion counter each time she becomes tapped; at three, 2 damage to each opponent", () => {
    let s = scenario({ p1: { battlefield: [{ name: "Beckett Mariner, Impetuous Ensign", counters: { promotion: 2 } }] } });
    const beckett = idOf(s, "p1", "battlefield", "Beckett Mariner, Impetuous Ensign");
    s = settleNoBlocks(attack(s, [beckett]));
    expect(s.objects[beckett]?.counters.promotion ?? 0).toBe(0);
    // The trigger's 2 damage (before combat damage).
    expect(s.players.p2?.life).toBe(18);
  });

  it("Dominion Infiltration: X token copies with changeling and haste, exiled at the end step", () => {
    let s = scenario({
      p1: { battlefield: lands("Mountain", 5), hand: ["Dominion Infiltration"] },
      p2: { battlefield: ["Bear Cub", "Llanowar Elves"] },
    });
    const targets = [idOf(s, "p2", "battlefield", "Bear Cub"), idOf(s, "p2", "battlefield", "Llanowar Elves")];
    s = settle(cast(s, "p1", "Dominion Infiltration", { x: 2, targets: { t: targets } }));
    const tokens = s.battlefield.filter((id) => s.objects[id]?.isToken && s.objects[id]?.controller === "p1");
    expect(namesIn(s, tokens).sort()).toEqual(["Bear Cub", "Llanowar Elves"]);
    for (const id of tokens) expect(chars(s, id).keywords).toEqual(expect.arrayContaining(["changeling", "haste"]));
    s = advanceUntil(s, (x) => x.turn.active === "p2");
    expect(s.battlefield.filter((id) => s.objects[id]?.isToken)).toHaveLength(0);
  });

  it("Khaaaaaaaaaaaannn!: twice X damage; the creature is exiled if it would die", () => {
    let s = scenario({
      p1: { battlefield: lands("Mountain", 3), hand: ["Khaaaaaaaaaaaannn!"] },
      p2: { battlefield: ["Fire Elemental"] },
    });
    const fire = idOf(s, "p2", "battlefield", "Fire Elemental");
    s = settle(cast(s, "p1", "Khaaaaaaaaaaaannn!", { x: 2, targets: { t: [fire] } }));
    expect(s.exile.some((id) => nameOf(s, id) === "Fire Elemental")).toBe(true);
  });

  it("Exploratory Mission: landfall exiles to the next nonland card, playable this turn; {R}{R} at five counters", () => {
    let s = scenario({
      p1: {
        battlefield: [{ name: "Exploratory Mission", counters: { quest: 4 } }],
        hand: ["Mountain"],
        library: ["Forest", "Bear Cub", "Forest"],
      },
    });
    s = settle(act(s, "p1", { type: "playLand", card: idOf(s, "p1", "hand", "Mountain") }));
    const cub = s.exile.find((id) => nameOf(s, id) === "Bear Cub") as string;
    expect(cub).toBeDefined();
    // Five quest counters: {R}{R}.
    expect(s.players.p1?.manaPool.R ?? 0).toBe(2);
  });

  it("Quark: a Treasure at each upkeep, and you can't sacrifice Treasure tokens", () => {
    let s = scenario({ active: "p2", p1: { battlefield: ["Quark, Humble Proprietor"] } });
    s = settle(advanceUntil(s, (x) => x.turn.step === "draw"));
    const treasure = s.battlefield.find((id) => nameOf(s, id) === "Treasure") as string;
    expect(treasure).toBeDefined();
    expect(chars(s, treasure).keywords).toContain("cantBeSacrificed");
  });

  it("Ravenous Cosmozoan and Red Alert!: cost reductions", () => {
    const cosmo = scenario({
      p1: {
        battlefield: lands("Mountain", 3),
        hand: ["Ravenous Cosmozoan"],
        graveyard: ["Burst Lightning", "Opt", "Bear Cub", "Forest"],
      },
    });
    // {5}{R} minus 2 (two noncreature, nonland cards): four lands are needed.
    expect(castable(cosmo, "p1", idOf(cosmo, "p1", "hand", "Ravenous Cosmozoan"))).toBe(false);
    const four = scenario({
      p1: {
        battlefield: lands("Mountain", 4),
        hand: ["Ravenous Cosmozoan"],
        graveyard: ["Burst Lightning", "Opt", "Bear Cub", "Forest"],
      },
    });
    expect(castable(four, "p1", idOf(four, "p1", "hand", "Ravenous Cosmozoan"))).toBe(true);
  });

  it("Will Riker: two land cards from the library onto the battlefield, sacrificed at the end step", () => {
    let s = scenario({
      p1: { battlefield: ["Will Riker, First in the Field"], library: ["Bear Cub", "Forest", "Opt", "Island", "Swamp"] },
    });
    s = settle(advanceUntil(s, (x) => x.turn.step === "beginCombat" && x.stack.length > 0));
    expect(idsOf(s, "p1", "battlefield", "Forest")).toHaveLength(1);
    expect(idsOf(s, "p1", "battlefield", "Island")).toHaveLength(1);
    s = settle(advanceUntil(s, (x) => x.turn.active === "p2"));
    expect(idsOf(s, "p1", "battlefield", "Forest")).toHaveLength(0);
    expect(idsOf(s, "p1", "battlefield", "Island")).toHaveLength(0);
  });

  it("Worf, Intelligence Contractor: a creature with mana value 3 or less of each opponent until end of turn, a hasty Warrior", () => {
    let s = scenario({
      p1: { battlefield: lands("Mountain", 3), hand: ["Worf, Intelligence Contractor"] },
      p2: { battlefield: [{ name: "Bear Cub", tapped: true }] },
    });
    const cub = idOf(s, "p2", "battlefield", "Bear Cub");
    s = settle(cast(s, "p1", "Worf, Intelligence Contractor"), (req) =>
      req.type === "pick" && req.options.includes(cub) ? [cub] : undefined,
    );
    expect(s.objects[cub]?.controller).toBe("p1");
    expect(s.objects[cub]?.tapped).toBe(false);
    expect(chars(s, cub).subtypes).toContain("Warrior");
    s = advanceUntil(s, (x) => x.turn.active === "p2");
    expect(s.objects[cub]?.controller).toBe("p2");
  });

  it("The Naked Time: II, the creatures entering this turn get a +1/+1 counter and haste", () => {
    let s = scenario({
      p1: {
        battlefield: [...lands("Forest", 2), { name: "The Naked Time", counters: { lore: 1 } }],
        hand: ["Bear Cub"],
        library: lands("Forest", 3),
      },
    });
    s = settle(advanceUntil(s, (x) => x.turn.active === "p1" && x.turn.number > 3 && x.turn.step === "main1"));
    s = settle(cast(s, "p1", "Bear Cub"));
    const cub = idOf(s, "p1", "battlefield", "Bear Cub");
    expect(s.objects[cub]?.counters["+1/+1"]).toBe(1);
    expect(chars(s, cub).keywords).toContain("haste");
  });

  it("Genesis Effect: 6 damage, destroys a land of yours, a tapped New Planet", () => {
    let s = scenario({
      p1: { battlefield: lands("Mountain", 6), hand: ["Genesis Effect"] },
      p2: { battlefield: ["Fire Elemental"] },
    });
    const mountain = idOf(s, "p1", "battlefield", "Mountain");
    s = settle(
      cast(s, "p1", "Genesis Effect", { targets: { c: [idOf(s, "p2", "battlefield", "Fire Elemental")], l: [mountain] } }),
    );
    expect(idsOf(s, "p2", "graveyard", "Fire Elemental")).toHaveLength(1);
    const planet = s.battlefield.find((id) => nameOf(s, id) === "New Planet") as string;
    expect(s.objects[planet]?.tapped).toBe(true);
    expect(chars(s, planet).subtypes).toContain("Planet");
  });
});

describe("Star Trek: green", () => {
  it("Holo-Engineer: your tokens are 3/3 Illusions instead (a Food becomes an Illusion)", () => {
    let s = scenario({ p1: { battlefield: [...lands("Forest", 2), "Holo-Engineer"], hand: ["Neelix, Moral Support"] } });
    s = settle(cast(s, "p1", "Neelix, Moral Support"));
    expect(s.battlefield.some((id) => nameOf(s, id) === "Food")).toBe(false);
    expect(s.battlefield.filter((id) => nameOf(s, id) === "Illusion")).toHaveLength(1);
  });

  it("Captain Kathryn Janeway: an additional land; each creature of yours that enters explores", () => {
    let s = scenario({
      p1: { battlefield: lands("Forest", 4), hand: ["Captain Kathryn Janeway", "Forest", "Forest"], library: ["Opt", "Forest"] },
    });
    s = settle(cast(s, "p1", "Captain Kathryn Janeway"));
    const janeway = idOf(s, "p1", "battlefield", "Captain Kathryn Janeway");
    // Opt is not a land: a +1/+1 counter.
    expect(s.objects[janeway]?.counters["+1/+1"]).toBe(1);
    s = act(s, "p1", { type: "playLand", card: idsOf(s, "p1", "hand", "Forest")[0] as string });
    expect(legalActions(s, "p1").some((a) => a.type === "playLand")).toBe(true);
  });

  it("Captain Pike: power and toughness equal to the differently named lands; lands from the top of the library", () => {
    const s = scenario({
      p1: { battlefield: [...lands("Forest", 3), "Island", "Captain Pike, Fullness of Time"], library: ["Swamp"] },
    });
    const pike = idOf(s, "p1", "battlefield", "Captain Pike, Fullness of Time");
    expect(chars(s, pike).power).toBe(2);
    expect(chars(s, pike).toughness).toBe(2);
    const top = s.players.p1?.library[0] as string;
    expect(legalActions(s, "p1").some((a) => a.type === "playLand" && a.card === top)).toBe(true);
    const t = act(s, "p1", { type: "playLand", card: top });
    expect(idsOf(t, "p1", "battlefield", "Swamp")).toHaveLength(1);
    // A third name: 3/3.
    expect(chars(t, pike).power).toBe(3);
  });

  it("Dr. Joseph M'Benga: twice as many counters on your creatures; the others with counters have hexproof", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Plains", 1), "Dr. Joseph M'Benga", "Bear Cub"], hand: ["Emergency Medical Hologram"] },
    });
    const cub = idOf(s, "p1", "battlefield", "Bear Cub");
    s = settle(cast(s, "p1", "Emergency Medical Hologram", { targets: { t: [cub] } }), (req) =>
      req.type === "pick" && req.options.includes(cub) ? [cub] : undefined,
    );
    expect(s.objects[cub]?.counters["+1/+1"]).toBe(2);
    expect(chars(s, cub).keywords).toContain("hexproof");
  });

  it("Branching Timeline: the permanent cards among the top X enter tapped", () => {
    let s = scenario({
      p1: {
        battlefield: [...lands("Forest", 6), "Island", "Swamp"],
        hand: ["Branching Timeline"],
        library: ["Bear Cub", "Opt", "Plains", "Llanowar Elves"],
      },
    });
    s = settle(cast(s, "p1", "Branching Timeline"));
    // Forest, Island, Swamp: three cards.
    expect(s.objects[idOf(s, "p1", "battlefield", "Bear Cub")]?.tapped).toBe(true);
    expect(idsOf(s, "p1", "battlefield", "Plains")).toHaveLength(1);
    expect(idsOf(s, "p1", "battlefield", "Llanowar Elves")).toHaveLength(0);
  });

  it("Genesis Device: a basic land or Planet as it enters; sacrifice lands for that many", () => {
    let s = scenario({
      p1: { battlefield: lands("Forest", 3), hand: ["Genesis Device"], library: ["Vulcan", "Island", "Swamp"] },
    });
    s = settle(cast(s, "p1", "Genesis Device"), (req, _p, cur) => pickNamed(cur, req, "Vulcan"));
    expect(idsOf(s, "p1", "battlefield", "Vulcan")).toHaveLength(1);
  });

  it("Jake Sisko: landfall gains 1 life; the second resolution this turn investigates", () => {
    let s = scenario({
      p1: {
        battlefield: [...lands("Forest", 3), "Jake Sisko, War Correspondent"],
        hand: ["Forest", "David and Carol Marcus, Creators"],
      },
    });
    s = settle(act(s, "p1", { type: "playLand", card: idOf(s, "p1", "hand", "Forest") }));
    expect(s.players.p1?.life).toBe(21);
    s = settle(cast(s, "p1", "David and Carol Marcus, Creators"));
    // The New Planet token: a second landfall, a Clue.
    expect(s.players.p1?.life).toBe(22);
    expect(s.battlefield.some((id) => nameOf(s, id) === "Clue")).toBe(true);
  });

  it("Jadzia Dax: at your first main phase, a +1/+1 counter and {G} per counter", () => {
    let s = scenario({
      active: "p2",
      p1: { battlefield: [{ name: "Jadzia Dax, Living Legacy", counters: { "+1/+1": 1 } }], library: lands("Forest", 3) },
    });
    s = settle(advanceUntil(s, (x) => x.turn.active === "p1" && x.turn.step === "main1" && x.stack.length > 0));
    expect(s.objects[idOf(s, "p1", "battlefield", "Jadzia Dax, Living Legacy")]?.counters["+1/+1"]).toBe(2);
    expect(s.players.p1?.manaPool.G).toBe(2);
  });

  it("Common Goal: one or two creatures of yours each deal damage equal to their power", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Forest", 2), "Bear Cub", "Llanowar Elves"], hand: ["Common Goal"] },
      p2: { battlefield: ["Serra Angel"] },
    });
    const angel = idOf(s, "p2", "battlefield", "Serra Angel");
    s = settle(
      cast(s, "p1", "Common Goal", {
        targets: { a: [idOf(s, "p1", "battlefield", "Bear Cub"), idOf(s, "p1", "battlefield", "Llanowar Elves")], b: [angel] },
      }),
    );
    expect(s.objects[angel]?.damage).toBe(3);
  });

  it("Temporal Conqueror: mill 3, a land card to your hand, otherwise a Treasure", () => {
    let s = scenario({
      p1: { battlefield: lands("Forest", 3), hand: ["Temporal Conqueror"], library: ["Opt", "Bear Cub", "Opt", "Forest"] },
    });
    s = settle(cast(s, "p1", "Temporal Conqueror"));
    expect(s.battlefield.some((id) => nameOf(s, id) === "Treasure")).toBe(true);
  });

  it("Species 8472: strange new worlds life, can't be blocked by artifact creatures", () => {
    let s = scenario({ p1: { battlefield: [...lands("Forest", 4), "Island", "Swamp"], hand: ["Species 8472"] } });
    s = settle(cast(s, "p1", "Species 8472"));
    expect(s.players.p1?.life).toBe(23);
  });

  it("Support Mission: a creature of yours enters with a +1/+1 counter; two at five quest counters", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Forest", 2), { name: "Support Mission", counters: { quest: 4 } }], hand: ["Bear Cub"] },
    });
    s = settle(cast(s, "p1", "Bear Cub"));
    expect(s.objects[idOf(s, "p1", "battlefield", "Bear Cub")]?.counters["+1/+1"]).toBe(2);
  });
});

describe("Star Trek: multicolored", () => {
  it("Borg Cube: exiles a creature as nothing is exiled with it, then assimilates it when it attacks", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Plains", 4), ...lands("Swamp", 3)], hand: ["Borg Cube"] },
      p2: { battlefield: ["Serra Angel"] },
    });
    const angel = idOf(s, "p2", "battlefield", "Serra Angel");
    s = settle(cast(s, "p1", "Borg Cube"), (req) => (req.type === "pick" && req.options.includes(angel) ? [angel] : undefined));
    const exiled = s.exile.find((id) => nameOf(s, id) === "Serra Angel") as string;
    expect(exiled).toBeDefined();
    const cube = idOf(s, "p1", "battlefield", "Borg Cube");
    expect(s.objects[cube]?.linked).toContain(exiled);
  });

  it("Live Long and Prosper: double your life, draw as many cards as in your hand", () => {
    let s = scenario({
      p1: {
        life: 15,
        battlefield: [...lands("Plains", 4), ...lands("Island", 3)],
        hand: ["Live Long and Prosper", "Opt", "Opt"],
        library: lands("Island", 5),
      },
    });
    s = settle(cast(s, "p1", "Live Long and Prosper"));
    expect(s.players.p1?.life).toBe(30);
    expect(s.players.p1?.hand).toHaveLength(4);
  });

  it("Worf, Honor-Bound Warrior: total power 8 or greater doubles his power", () => {
    let s = scenario({
      p1: { battlefield: [{ name: "Worf, Honor-Bound Warrior", counters: { "+1/+1": 2 } }, "Serra Angel", "Bear Cub"] },
    });
    const worf = idOf(s, "p1", "battlefield", "Worf, Honor-Bound Warrior");
    s = settleNoBlocks(attack(s, [worf]));
    expect(chars(s, worf).power).toBe(6);
  });

  it("Sarek: a card for every five creature types among non-Borg creatures", () => {
    let s = scenario({
      active: "p2",
      p1: {
        battlefield: ["Sarek, Federation Ambassador", "Sulu, Space Swashbuckler", "Hologram Janeway", "Bear Cub"],
        library: lands("Island", 3),
      },
    });
    // Vulcan, Advisor, Human, Pilot, Illusion, Officer, Bear: seven types, one card.
    s = settle(advanceUntil(s, (x) => x.turn.active === "p1" && x.turn.step === "beginCombat" && x.stack.length > 0));
    expect(s.players.p1?.hand).toHaveLength(2);
  });

  it("Zero: an exiled nonland card its owner may play for {2} more", () => {
    let s = scenario({
      p1: { battlefield: lands("Plains", 3), hand: ["Zero, Incorporeal Sensate"] },
      p2: { battlefield: lands("Forest", 4), hand: ["Bear Cub"] },
    });
    s = settle(cast(s, "p1", "Zero, Incorporeal Sensate"), (req, _p, cur) => pickNamed(cur, req, "Bear Cub"));
    const cub = s.exile.find((id) => nameOf(s, id) === "Bear Cub") as string;
    expect(cub).toBeDefined();
    const t = advanceUntil(s, (x) => x.turn.active === "p2" && x.turn.step === "main1");
    // {1}{G} + {2}: four Forests.
    expect(castable(t, "p2", cub)).toBe(true);
  });

  it("Year of Hell: each player draws, 2 damage to each player", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Island", 2), "Mountain"], hand: ["Year of Hell"], library: lands("Island", 3) },
      p2: { library: lands("Forest", 3) },
    });
    s = settle(cast(s, "p1", "Year of Hell"));
    expect(s.players.p1?.life).toBe(18);
    expect(s.players.p2?.life).toBe(18);
    expect(s.players.p2?.hand).toHaveLength(1);
  });

  it("Gowron: sacrificing a Klingon gives trample, a card and 1 life lost", () => {
    let s = scenario({ p1: { battlefield: ["Gowron, Eager for Battle", "Cha'DIch Investigator"], library: lands("Swamp", 3) } });
    const gowron = idOf(s, "p1", "battlefield", "Gowron, Eager for Battle");
    const a = legalActions(s, "p1").find((x) => x.type === "activate" && x.source === gowron);
    if (a?.type !== "activate") throw new Error("no ability");
    s = settle(
      act(s, "p1", {
        type: "activate",
        source: gowron,
        ability: a.ability,
        sacrifice: [idOf(s, "p1", "battlefield", "Cha'DIch Investigator")],
      }),
    );
    expect(chars(s, gowron).keywords).toContain("trample");
    expect(s.players.p1?.hand).toHaveLength(1);
    expect(s.players.p1?.life).toBe(19);
    // Another creature died: +1/+1 counter.
    expect(s.objects[gowron]?.counters["+1/+1"]).toBe(1);
  });

  it("Mirror Universe Intrusion: kicked, a token copy with menace of each opposing creature", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Island", 4), ...lands("Swamp", 5)], hand: ["Mirror Universe Intrusion"] },
      p2: { battlefield: ["Bear Cub", "Serra Angel"] },
    });
    s = settle(cast(s, "p1", "Mirror Universe Intrusion", { kicked: true, mode: 1, targets: { p: ["p2"] } }));
    const tokens = s.battlefield.filter((id) => s.objects[id]?.isToken && s.objects[id]?.controller === "p1");
    expect(namesIn(s, tokens).sort()).toEqual(["Bear Cub", "Serra Angel"]);
    for (const id of tokens) expect(chars(s, id).keywords).toContain("menace");
  });

  it("The Traveler: power equal to the differently named lands", () => {
    const s = scenario({ p1: { battlefield: ["The Traveler", "Forest", "Island", "Island"] } });
    expect(chars(s, idOf(s, "p1", "battlefield", "The Traveler")).power).toBe(2);
  });

  it("Seven of Nine: a card whenever you face a dilemma", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Island", 2), "Seven of Nine"], hand: ["Test of Priorities"], library: lands("Island", 5) },
    });
    s = settle(act(s, "p1", { type: "cast", card: idOf(s, "p1", "hand", "Test of Priorities"), mode: 0 }));
    // Surveil 2 then draw, and the dilemma's card.
    expect(s.players.p1?.hand).toHaveLength(2);
  });
});

describe("Star Trek: colorless cards and lands", () => {
  it("Planets: enter tapped and gain 1 life", () => {
    let s = scenario({ p1: { hand: ["Vulcan"] } });
    s = settle(act(s, "p1", { type: "playLand", card: idOf(s, "p1", "hand", "Vulcan") }));
    expect(s.objects[idOf(s, "p1", "battlefield", "Vulcan")]?.tapped).toBe(true);
    expect(s.players.p1?.life).toBe(21);
  });

  it("Outposts: untapped with two other lands, a mode as they enter; tapped otherwise, nothing", () => {
    let s = scenario({ p1: { battlefield: lands("Plains", 2), hand: ["Federation Outpost"] } });
    s = settle(act(s, "p1", { type: "playLand", card: idOf(s, "p1", "hand", "Federation Outpost") }), (req) =>
      req.intent === "triggerMode" ? ["0"] : undefined,
    );
    expect(s.objects[idOf(s, "p1", "battlefield", "Federation Outpost")]?.tapped).toBe(false);
    expect(s.players.p1?.life).toBe(22);
    let t = scenario({ p1: { battlefield: lands("Plains", 1), hand: ["Federation Outpost"] } });
    t = settle(act(t, "p1", { type: "playLand", card: idOf(t, "p1", "hand", "Federation Outpost") }));
    expect(t.objects[idOf(t, "p1", "battlefield", "Federation Outpost")]?.tapped).toBe(true);
    expect(t.players.p1?.life).toBe(20);
  });

  it("Subspace Anomaly: two Officers and a tapped New Planet", () => {
    let s = scenario({ p1: { battlefield: [...lands("Plains", 5), "Subspace Anomaly"] } });
    const anomaly = idOf(s, "p1", "battlefield", "Subspace Anomaly");
    const a = legalActions(s, "p1").find((x) => x.type === "activate" && x.source === anomaly && !x.label?.includes("{C}"));
    if (a?.type !== "activate") throw new Error("no ability");
    s = settle(act(s, "p1", { type: "activate", source: anomaly, ability: a.ability }));
    expect(officers(s)).toHaveLength(2);
    expect(s.battlefield.some((id) => nameOf(s, id) === "New Planet")).toBe(true);
    expect(idsOf(s, "p1", "graveyard", "Subspace Anomaly")).toHaveLength(1);
  });

  it("Engineered Explosives: sunburst charge counters; destroys each nonland permanent of that mana value", () => {
    let s = scenario({
      p1: { battlefield: ["Plains", "Island", ...lands("Mountain", 2)], hand: ["Engineered Explosives"] },
      p2: { battlefield: ["Bear Cub", "Llanowar Elves"] },
    });
    s = settle(cast(s, "p1", "Engineered Explosives", { x: 2 }));
    const ee = idOf(s, "p1", "battlefield", "Engineered Explosives");
    const charge = s.objects[ee]?.counters.charge ?? 0;
    expect(charge).toBeGreaterThanOrEqual(1);
    const t = scenario({
      p1: { battlefield: [...lands("Mountain", 2), { name: "Engineered Explosives", counters: { charge: 2 } }] },
      p2: { battlefield: ["Bear Cub", "Llanowar Elves"] },
    });
    const ex = idOf(t, "p1", "battlefield", "Engineered Explosives");
    const ab = legalActions(t, "p1").find((x) => x.type === "activate" && x.source === ex);
    if (ab?.type !== "activate") throw new Error("no ability");
    const u = settle(act(t, "p1", { type: "activate", source: ex, ability: ab.ability }));
    expect(idsOf(u, "p2", "graveyard", "Bear Cub")).toHaveLength(1);
    expect(idsOf(u, "p2", "battlefield", "Llanowar Elves")).toHaveLength(1);
  });

  it("Tea, Earl Grey, Hot: draws as it enters; its modal ability is a dilemma", () => {
    let s = scenario({ p1: { battlefield: lands("Island", 4), hand: ["Tea, Earl Grey, Hot"], library: lands("Island", 3) } });
    s = settle(cast(s, "p1", "Tea, Earl Grey, Hot"));
    expect(s.players.p1?.hand).toHaveLength(1);
    const tea = idOf(s, "p1", "battlefield", "Tea, Earl Grey, Hot");
    const a = legalActions(s, "p1").find((x) => x.type === "activate" && x.source === tea && x.label?.includes("3 life"));
    if (a?.type !== "activate") throw new Error("no ability");
    s = settle(act(s, "p1", { type: "activate", source: tea, ability: a.ability }));
    expect(s.players.p1?.life).toBe(23);
    expect(dilemmas(s)).toBe(1);
  });

  it("Crystalline Entity: cast, it destroys all nonartifact creatures", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Island", 8), "Bear Cub", "Tenacious Drone"], hand: ["Crystalline Entity"] },
      p2: { battlefield: ["Serra Angel"] },
    });
    s = settle(cast(s, "p1", "Crystalline Entity"));
    expect(idsOf(s, "p1", "graveyard", "Bear Cub")).toHaveLength(1);
    expect(idsOf(s, "p2", "graveyard", "Serra Angel")).toHaveLength(1);
    expect(idsOf(s, "p1", "battlefield", "Tenacious Drone")).toHaveLength(1);
  });

  it("Deep Space 9: the permanent cards among the top four onto the battlefield", () => {
    let s = scenario({
      p1: {
        battlefield: lands("Island", 9),
        hand: ["Deep Space 9"],
        library: ["Bear Cub", "Opt", "Forest", "Burst Lightning", "Island"],
      },
    });
    s = settle(cast(s, "p1", "Deep Space 9"));
    expect(idsOf(s, "p1", "battlefield", "Bear Cub")).toHaveLength(1);
    expect(idsOf(s, "p1", "battlefield", "Forest")).toHaveLength(1);
    expect(s.exile.filter((id) => ["Opt", "Burst Lightning"].includes(nameOf(s, id) ?? ""))).toHaveLength(2);
  });

  it("Combadge: casting it copies it (a token Combadge)", () => {
    let s = scenario({ p1: { battlefield: lands("Island", 3), hand: ["Combadge"] } });
    s = settle(cast(s, "p1", "Combadge"));
    const badges = idsOf(s, "p1", "battlefield", "Combadge");
    expect(badges).toHaveLength(2);
    expect(badges.filter((id) => s.objects[id]?.isToken)).toHaveLength(1);
  });

  it("Sickbay: 1 life per creature entering; X +1/+1 counters, 1 plus the life gained this turn", () => {
    let s = scenario({ p1: { battlefield: [...lands("Forest", 2), "Sickbay"], hand: ["Bear Cub"] } });
    s = settle(cast(s, "p1", "Bear Cub"));
    expect(s.players.p1?.life).toBe(21);
    s = settle(advanceUntil(s, (x) => x.turn.step === "beginCombat" && x.stack.length > 0));
    expect(s.objects[idOf(s, "p1", "battlefield", "Bear Cub")]?.counters["+1/+1"]).toBe(2);
  });

  it("Starfleet Academy: federation mana of one color", () => {
    let s = scenario({
      p1: { battlefield: ["Starfleet Academy", ...lands("Plains", 5), "Sulu, Space Swashbuckler", "Hologram Janeway"] },
    });
    const academy = idOf(s, "p1", "battlefield", "Starfleet Academy");
    const a = legalActions(s, "p1").find((x) => x.type === "activate" && x.source === academy && x.label?.includes("Federation"));
    if (a?.type !== "activate") throw new Error("no ability");
    s = settle(act(s, "p1", { type: "activate", source: academy, ability: a.ability }), (req) =>
      req.type === "pick" && req.options.includes("U") ? ["U"] : undefined,
    );
    // Human, Pilot, Illusion, Officer: four.
    expect(Object.values(s.players.p1?.manaPool ?? {}).reduce((n, v) => n + v, 0)).toBe(4);
  });
});

describe("Star Trek: unique cards", () => {
  it("Dr. Beverly Crusher: an ability triggered by your life gain triggers twice (her own counter too)", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Plains", 1), "Dr. Beverly Crusher"], hand: ["Emergency Medical Hologram"] },
    });
    const crusher = idOf(s, "p1", "battlefield", "Dr. Beverly Crusher");
    s = settle(cast(s, "p1", "Emergency Medical Hologram", { targets: { t: [crusher] } }), (req) =>
      req.type === "pick" && req.options.includes(crusher) ? [crusher] : undefined,
    );
    // The Hologram's counter, then two for the life gained.
    expect(s.objects[crusher]?.counters["+1/+1"]).toBe(3);
  });

  it("Lwaxana Troi: another creature's triggers trigger twice for as long as she stays tapped", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Mountain", 3), "Lwaxana Troi, Charming Guest", "Planetary Patrol"], hand: ["Mountain"] },
    });
    const lwaxana = idOf(s, "p1", "battlefield", "Lwaxana Troi, Charming Guest");
    const patrol = idOf(s, "p1", "battlefield", "Planetary Patrol");
    const a = legalActions(s, "p1").find((x) => x.type === "activate" && x.source === lwaxana);
    if (a?.type !== "activate") throw new Error("no ability");
    s = settle(act(s, "p1", { type: "activate", source: lwaxana, ability: a.ability, targets: { t: [patrol] } }));
    s = settle(act(s, "p1", { type: "playLand", card: idOf(s, "p1", "hand", "Mountain") }));
    // Landfall twice: +2/+2.
    expect(chars(s, patrol).power).toBe(4);
  });

  it("Kai Winn: an opponent who casts a spell with the chosen name loses 3 life", () => {
    let s = scenario({
      active: "p2",
      p1: { battlefield: ["Kai Winn, Faithless Leader"] },
      p2: { battlefield: lands("Forest", 2), hand: ["Bear Cub"] },
    });
    const kai = idOf(s, "p1", "battlefield", "Kai Winn, Faithless Leader");
    s.objects[kai] = { ...(s.objects[kai] as NonNullable<S["objects"][string]>), chosen: { cardName: "Bear Cub" } };
    s = settle(cast(s, "p2", "Bear Cub"));
    expect(s.players.p2?.life).toBe(17);
  });

  it("All Good Things...: chapter IV gains 10 life only if the cards exiled with it share a card type", () => {
    const run = (hand: string[]) => {
      let s = scenario({
        p1: {
          battlefield: [...lands("Forest", 3), ...lands("Island", 2)],
          hand: ["All Good Things...", ...hand],
          library: lands("Island", 12),
        },
      });
      // Each chapter I to III exiles the next card of `hand`.
      const answer = (req: ChoiceRequest, _p: string, cur: S) =>
        req.type === "pick" && req.intent !== "triggerMode"
          ? req.options.filter((o) => hand.includes(nameOf(cur, o) ?? "")).slice(0, 1)
          : undefined;
      s = settle(cast(s, "p1", "All Good Things..."), answer);
      for (let t = 0; t < 3; t++)
        s = settle(
          advanceUntil(s, (x) => x.turn.active === "p1" && x.turn.step === "main1" && x.stack.length > 0),
          answer,
        );
      return s.players.p1?.life;
    };
    expect(run(["Opt", "Think Twice", "Cancel"])).toBe(30);
    expect(run(["Opt", "Bear Cub", "Cancel"])).toBe(20);
  });

  it("Nog: a Rogue becomes a 3/4 Ferengi Scout, then a Scout becomes a Ferengi Officer", () => {
    let s = scenario({ p1: { battlefield: [...lands("Forest", 4), "Nog, Ambitious Cadet"] } });
    const nog = idOf(s, "p1", "battlefield", "Nog, Ambitious Cadet");
    const activate = (cur: S, label: string) => {
      const a = legalActions(cur, "p1").find((x) => x.type === "activate" && x.source === nog && x.label?.includes(label));
      if (a?.type !== "activate") throw new Error(`no ability ${label}`);
      return settle(act(cur, "p1", { type: "activate", source: nog, ability: a.ability }));
    };
    s = activate(s, "Rogue");
    expect(chars(s, nog).subtypes).toEqual(expect.arrayContaining(["Ferengi", "Scout"]));
    expect(chars(s, nog).power).toBe(3);
    expect(chars(s, nog).toughness).toBe(4);
    s = activate(s, "Officer");
    expect(chars(s, nog).subtypes).toEqual(expect.arrayContaining(["Ferengi", "Officer"]));
    expect(chars(s, nog).subtypes).not.toContain("Scout");
    expect(chars(s, nog).power).toBe(3);
  });

  it("Ensign Pavel Chekov: each opponent exiles the top X, you may play one of their lands", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Island", 3), "Plains"], hand: ["Ensign Pavel Chekov"] },
      p2: { library: ["Opt", "Forest", "Swamp"] },
    });
    s = settle(cast(s, "p1", "Ensign Pavel Chekov"));
    const forest = s.exile.find((id) => nameOf(s, id) === "Forest") as string;
    expect(forest).toBeDefined();
    expect(legalActions(s, "p1").some((a) => a.type === "playLand" && a.card === forest)).toBe(true);
  });

  it("Gwyndala: enters with a Neuroflux Heirloom attached", () => {
    let s = scenario({ p1: { battlefield: lands("Island", 2), hand: ["Gwyndala, the Progeny"] } });
    s = settle(cast(s, "p1", "Gwyndala, the Progeny"));
    const gwyndala = idOf(s, "p1", "battlefield", "Gwyndala, the Progeny");
    const heirloom = s.battlefield.find((id) => nameOf(s, id) === "Neuroflux Heirloom") as string;
    expect(s.objects[heirloom]?.attachedTo).toBe(gwyndala);
    expect(chars(s, gwyndala).power).toBe(2);
  });

  it("Sylvia Tilly: pay {1} and exile a card from your graveyard for a +1/+1 counter", () => {
    let s = scenario({ p1: { battlefield: [...lands("Forest", 1), "Sylvia Tilly, Joy of Discovery"], graveyard: ["Opt"] } });
    const sylvia = idOf(s, "p1", "battlefield", "Sylvia Tilly, Joy of Discovery");
    s = settle(
      advanceUntil(s, (x) => x.turn.step === "beginCombat" && x.stack.length > 0),
      (req) => (req.intent === "may" ? [1] : req.type === "pick" && req.options.includes(sylvia) ? [sylvia] : undefined),
    );
    expect(s.objects[sylvia]?.counters["+1/+1"]).toBe(1);
    expect(s.exile.some((id) => nameOf(s, id) === "Opt")).toBe(true);
  });

  it("Brazen Bluff: if the opponent doesn't exile their spell, you cast a noncreature spell for free", () => {
    let s = scenario({
      active: "p2",
      p1: { battlefield: lands("Mountain", 2), hand: ["Brazen Bluff", "Burst Lightning"] },
      p2: { battlefield: lands("Island", 1), hand: ["Opt"], library: lands("Island", 3) },
    });
    s = act(s, "p2", { type: "cast", card: idOf(s, "p2", "hand", "Opt") });
    s = advanceUntil(s, (x) => x.pending?.kind === "priority" && x.pending.player === "p1");
    s = cast(s, "p1", "Brazen Bluff", { targets: { t: [s.stack[0]?.id as string] } });
    for (let i = 0; i < 20 && !castNowOf(s); i++) {
      const p = s.pending;
      if (p?.kind === "choice")
        s = act(s, p.player, {
          type: "choose",
          values: p.player === "p2" && p.request.intent === "may" ? [0] : p.request.suggested,
        });
      else if (p?.kind === "priority") s = act(s, p.player, { type: "pass" });
    }
    expect(namesIn(s, castNowOf(s)?.cards ?? [])).toEqual(["Burst Lightning"]);
  });
});

describe("Star Trek: unique cards (engine)", () => {
  it("Dr. McCoy, Surly Surgeon: a creature of yours with a +1/+1 counter loses its counters instead of being destroyed", () => {
    let s = scenario({
      p1: { battlefield: [{ name: "Bear Cub", counters: { "+1/+1": 1 } }, "Dr. McCoy, Surly Surgeon"] },
      p2: { battlefield: lands("Swamp", 4), hand: ["He's Dead, Jim"], library: lands("Swamp", 2) },
      active: "p2",
    });
    const cub = idOf(s, "p1", "battlefield", "Bear Cub");
    s = settle(cast(s, "p2", "He's Dead, Jim", { targets: { t: [cub] } }));
    expect(idsOf(s, "p1", "battlefield", "Bear Cub")).toHaveLength(1);
    expect(s.objects[cub]?.counters["+1/+1"] ?? 0).toBe(0);
  });

  it("Dr. McCoy, Surly Surgeon: lethal damage is healed too", () => {
    let s = scenario({
      p1: { battlefield: [{ name: "Bear Cub", counters: { "+1/+1": 1 } }, "Dr. McCoy, Surly Surgeon"] },
      p2: { battlefield: lands("Mountain", 2), hand: ["Lightning Strike"] },
      active: "p2",
    });
    const cub = idOf(s, "p1", "battlefield", "Bear Cub");
    s = settle(cast(s, "p2", "Lightning Strike", { targets: { t: [cub] } }));
    expect(idsOf(s, "p1", "battlefield", "Bear Cub")).toHaveLength(1);
    expect(s.objects[cub]?.damage).toBe(0);
  });

  it("Dominion Saboteur: enters as a nonlegendary copy with the copied permanent's counters", () => {
    let s = scenario({
      p1: { battlefield: lands("Island", 5), hand: ["Dominion Saboteur"] },
      p2: { battlefield: [{ name: "Jett Reno, Problem Solver", counters: { "+1/+1": 2, stun: 1 } }] },
    });
    const jett = idOf(s, "p2", "battlefield", "Jett Reno, Problem Solver");
    s = settle(cast(s, "p1", "Dominion Saboteur"), (req) =>
      req.type === "pick" && req.options.includes(jett) ? [jett] : undefined,
    );
    const copy = s.battlefield.find((id) => s.objects[id]?.controller === "p1" && nameOf(s, id) !== "Island") as string;
    expect(chars(s, copy).name).toBe("Jett Reno, Problem Solver");
    expect(chars(s, copy).supertypes).not.toContain("Legendary");
    expect(s.objects[copy]?.counters).toMatchObject({ "+1/+1": 2, stun: 1 });
  });

  it("Khan, Vengeful Heart: may be cast from exile", () => {
    const s = scenario({ p1: { battlefield: lands("Swamp", 4) } });
    const t = scenario({ p1: { battlefield: lands("Swamp", 4), graveyard: ["Khan, Vengeful Heart"] } });
    const khan = idOf(t, "p1", "graveyard", "Khan, Vengeful Heart");
    t.objects[khan] = { ...(t.objects[khan] as NonNullable<S["objects"][string]>), zone: "exile" };
    t.players.p1 = { ...(t.players.p1 as NonNullable<S["players"][string]>), graveyard: [] };
    t.exile = [...t.exile, khan];
    expect(castable(t, "p1", khan)).toBe(true);
    expect(s).toBeDefined();
  });

  it("The City on the Edge of Forever: artifacts and creatures phase out and can't phase in while the Human remains", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Plains", 3), ...lands("Swamp", 2), "Bear Cub"], hand: ["The City on the Edge of Forever"] },
    });
    s = settle(cast(s, "p1", "The City on the Edge of Forever"));
    expect(idsOf(s, "p1", "battlefield", "Bear Cub")).toHaveLength(0);
    expect(s.battlefield.some((id) => nameOf(s, id) === "Human")).toBe(true);
    s = settle(advanceUntil(s, (x) => x.turn.active === "p1" && x.turn.number > 3 && x.turn.step === "main1"));
    // Still phased out: the Human says "permanents can't phase in".
    expect(idsOf(s, "p1", "battlefield", "Bear Cub")).toHaveLength(0);
  });

  it("Kira Nerys: a creature entering while you attack enters tapped and attacking, with +1/+1", () => {
    let s = scenario({
      p1: {
        battlefield: [...lands("Island", 2), "Kira Nerys, Firebrand"],
        hand: ["Cloistered Telepath"],
        library: lands("Island", 3),
      },
    });
    s = attack(s, [idOf(s, "p1", "battlefield", "Kira Nerys, Firebrand")]);
    s = advanceUntil(s, (x) => x.pending?.kind === "priority" && x.pending.player === "p1" && x.turn.step === "declareAttackers");
    s = settle(cast(s, "p1", "Cloistered Telepath"));
    const telepath = idOf(s, "p1", "battlefield", "Cloistered Telepath");
    expect(s.objects[telepath]?.tapped).toBe(true);
    expect(s.combat?.attackers.map((a) => a.id)).toContain(telepath);
    expect(chars(s, telepath).power).toBe(3);
  });

  it("First Contact: 2 life only if it's the first spell you've cast this game", () => {
    let s = scenario({
      p1: { battlefield: lands("Forest", 2), hand: ["First Contact"], library: ["Bear Cub", "Opt", "Forest", "Island", "Swamp"] },
    });
    s = settle(cast(s, "p1", "First Contact"), (req, _p, cur) => pickNamed(cur, req, "Bear Cub"));
    expect(namesIn(s, s.players.p1?.hand)).toEqual(["Bear Cub"]);
    expect(s.players.p1?.life).toBe(22);
    let t = scenario({
      p1: { battlefield: [...lands("Forest", 2), "Island"], hand: ["Opt", "First Contact"], library: lands("Island", 6) },
    });
    t = settle(cast(t, "p1", "Opt"));
    t = settle(cast(t, "p1", "First Contact"));
    expect(t.players.p1?.life).toBe(20);
  });

  it("Peace in Our Time: a player who draws at the beginning of combat can't attack; twelve counters win", () => {
    let s = scenario({ p1: { battlefield: ["Peace in Our Time", "Bear Cub"], library: lands("Forest", 3) } });
    s = advanceUntil(s, (x) => x.turn.step === "beginCombat" && x.pending?.kind === "choice");
    s = settle(s, (req) => (req.intent === "may" ? [1] : undefined));
    expect(s.objects[idOf(s, "p1", "battlefield", "Peace in Our Time")]?.counters.peace).toBe(1);
    s = advanceUntil(s, (x) => x.pending?.kind === "declareAttackers" || x.turn.step === "main2");
    if (s.pending?.kind === "declareAttackers") {
      const cub = idOf(s, "p1", "battlefield", "Bear Cub");
      expect(() => act(s, "p1", { type: "declareAttackers", attackers: [{ id: cub, defender: "p2" }] })).toThrow();
    }
    let t = scenario({
      active: "p2",
      p1: { battlefield: [{ name: "Peace in Our Time", counters: { peace: 12 } }], library: lands("Forest", 3) },
    });
    t = settle(advanceUntil(t, (x) => x.turn.active === "p1" && (x.turn.step === "upkeep" || !!x.over)));
    expect(t.winner).toBe("p1");
  });

  it("H.M.S. Bounty: with a Whale, combat damage gives an extra turn, once a game", () => {
    let s = scenario({
      p1: {
        battlefield: [{ name: "H.M.S. Bounty, Unlikely Timeship", counters: { charge: 8 } }, "Cetacean Ops"],
        library: lands("Island", 5),
      },
    });
    const ship = idOf(s, "p1", "battlefield", "H.M.S. Bounty, Unlikely Timeship");
    s = settleNoBlocks(attack(s, [ship]));
    s = settle(advanceUntil(s, (x) => x.turn.step === "combatDamage" && x.stack.length === 0 && x.players.p1?.hand.length === 1));
    expect(s.extraTurns ?? []).toContain("p1");
  });
});

describe("Star Trek: last unique cards", () => {
  it("Scotty: your instants and sorceries in your graveyard have beam me up during your main phase; Scotty can't be returned", () => {
    const alone = scenario({
      p1: { battlefield: [...lands("Mountain", 3), "Scotty, Miracle Worker"], graveyard: ["Burst Lightning"] },
    });
    expect(castable(alone, "p1", idOf(alone, "p1", "graveyard", "Burst Lightning"))).toBe(false);
    let s = scenario({
      p1: { battlefield: [...lands("Mountain", 3), "Scotty, Miracle Worker", "Bear Cub"], graveyard: ["Burst Lightning"] },
    });
    const bolt = idOf(s, "p1", "graveyard", "Burst Lightning");
    expect(castable(s, "p1", bolt)).toBe(true);
    s = settle(act(s, "p1", { type: "cast", card: bolt, targets: { t: ["p2"] } }));
    expect(s.players.p2?.life).toBe(18);
    expect(namesIn(s, s.players.p1?.hand)).toEqual(["Bear Cub"]);
    expect(s.exile.some((id) => nameOf(s, id) === "Burst Lightning")).toBe(true);
  });

  it("Vulcan Mind-Meld: each player may play the cards they exiled", () => {
    let s = scenario({
      p1: { battlefield: lands("Island", 1), hand: ["Vulcan Mind-Meld"], library: ["Bear Cub", "Island"] },
      p2: { library: ["Opt", "Forest", "Swamp"] },
    });
    s = settle(cast(s, "p1", "Vulcan Mind-Meld", { targets: { p: ["p2"] } }));
    const cub = s.exile.find((id) => nameOf(s, id) === "Bear Cub") as string;
    const forest = s.exile.find((id) => nameOf(s, id) === "Forest") as string;
    // Face down: only the opponent who exiled it looks at it, and may play it.
    expect(s.objects[cub]?.exiledFaceDown).toEqual(["p2"]);
    expect(s.objects[forest]?.exiledFaceDown).toEqual(["p1"]);
    expect(legalActions(s, "p1").some((a) => a.type === "playLand" && a.card === forest)).toBe(true);
  });

  it("The Holodeck: once during each of your turns, a permanent card from your graveyard", () => {
    const s = scenario({
      p1: { battlefield: [...lands("Forest", 4), "The Holodeck"], graveyard: ["Bear Cub", "Llanowar Elves", "Opt"] },
    });
    const cub = idOf(s, "p1", "graveyard", "Bear Cub");
    expect(castable(s, "p1", cub)).toBe(true);
    expect(castable(s, "p1", idOf(s, "p1", "graveyard", "Opt"))).toBe(false);
    const t = settle(act(s, "p1", { type: "cast", card: cub }));
    expect(castable(t, "p1", idOf(t, "p1", "graveyard", "Llanowar Elves"))).toBe(false);
  });

  it("Q, Stacking the Deck: the exiled nonland card can be copied and cast by exiling a card from your hand", () => {
    let s = scenario({
      p1: { battlefield: lands("Mountain", 6), hand: ["Q, Stacking the Deck", "Forest"], library: ["Burst Lightning"] },
    });
    s = settle(cast(s, "p1", "Q, Stacking the Deck"));
    const exiled = s.exile.find((id) => nameOf(s, id) === "Burst Lightning") as string;
    expect(exiled).toBeDefined();
    const emblem = s.players.p1?.command.find((id) => s.objects[id]?.isToken) as string;
    const a = legalActions(s, "p1").find((x) => x.type === "activate" && x.source === emblem);
    if (a?.type !== "activate") throw new Error("no ability");
    s = untilCastNow(act(s, "p1", { type: "activate", source: emblem, ability: a.ability }));
    expect(s.exile.some((id) => nameOf(s, id) === "Forest")).toBe(true);
  });
});
