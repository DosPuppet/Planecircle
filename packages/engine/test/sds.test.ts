/**
 * Stardates (SDS, reprints released with Star Trek, "Unlimited"): each handled card is checked against its Oracle text.
 */
import { describe, expect, it } from "vitest";
import { legalActions } from "../src/legal";
import { chars } from "../src/state";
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
  scenario,
  settle,
  settleNoBlocks,
} from "./helpers";

describe("Stardates", () => {
  it("Flare of Fortitude: cast by sacrificing a nontoken white creature; your life can't change, your permanents are protected", () => {
    let s = scenario({
      p1: { battlefield: ["Savannah Lions", "Bear Cub", "Mountain"], hand: ["Flare of Fortitude", "Burst Lightning"] },
    });
    const flare = idOf(s, "p1", "hand", "Flare of Fortitude");
    expect(castable(s, "p1", flare)).toBe(true);
    s = settle(
      act(s, "p1", {
        type: "cast",
        card: flare,
        alternative: true,
        picks: { altSacrifice: [idOf(s, "p1", "battlefield", "Savannah Lions")] },
      }),
    );
    expect(idsOf(s, "p1", "graveyard", "Savannah Lions")).toHaveLength(1);
    const cub = idOf(s, "p1", "battlefield", "Bear Cub");
    expect(chars(s, cub).keywords).toEqual(expect.arrayContaining(["hexproof", "indestructible"]));
    s = settle(cast(s, "p1", "Burst Lightning", { targets: { t: ["p1"] } }));
    expect(s.players.p1?.life).toBe(20);
  });

  it("Sisay, Weatherlight Captain: +1/+1 for each color among your other legendary permanents", () => {
    const s = scenario({ p1: { battlefield: ["Sisay, Weatherlight Captain", "Jhoira, Weatherlight Captain", "Captain Sisay"] } });
    // Jhoira: blue and red; Captain Sisay: green and white.
    expect(chars(s, idOf(s, "p1", "battlefield", "Sisay, Weatherlight Captain")).power).toBe(6);
  });

  it("Bruvac the Grandiloquent: opponents mill twice as many cards", () => {
    let s = scenario({
      p1: {
        life: 3,
        battlefield: [...lands("Plains", 2), ...lands("Island", 2), "Bruvac the Grandiloquent"],
        hand: ["Space-Time Anomaly"],
      },
      p2: { library: lands("Forest", 10) },
    });
    s = settle(cast(s, "p1", "Space-Time Anomaly", { targets: { t: ["p2"] } }));
    expect(s.players.p2?.library).toHaveLength(4);
  });

  it("Decree of Pain: destroys all creatures, a card per creature destroyed", () => {
    let s = scenario({
      p1: { battlefield: [...lands("Swamp", 8), "Bear Cub"], hand: ["Decree of Pain"], library: lands("Swamp", 5) },
      p2: { battlefield: ["Serra Angel", "Llanowar Elves"] },
    });
    s = settle(cast(s, "p1", "Decree of Pain"));
    expect(s.battlefield.filter((id) => chars(s, id).types.includes("Creature"))).toHaveLength(0);
    expect(s.players.p1?.hand).toHaveLength(3);
  });

  it("Torbran: your red sources deal 2 more damage to opponents", () => {
    let s = scenario({ p1: { battlefield: [...lands("Mountain", 1), "Torbran, Thane of Red Fell"], hand: ["Burst Lightning"] } });
    s = settle(cast(s, "p1", "Burst Lightning", { targets: { t: ["p2"] } }));
    expect(s.players.p2?.life).toBe(16);
  });

  it("Ertai Resurrected: counter a spell, its controller draws", () => {
    let s = scenario({
      active: "p2",
      p1: { battlefield: [...lands("Island", 2), ...lands("Swamp", 2)], hand: ["Ertai Resurrected"] },
      p2: { battlefield: lands("Forest", 2), hand: ["Bear Cub"], library: lands("Forest", 3) },
    });
    s = act(s, "p2", { type: "cast", card: idOf(s, "p2", "hand", "Bear Cub") });
    s = advanceUntil(s, (x) => x.pending?.kind === "priority" && x.pending.player === "p1");
    const cub = s.stack[0]?.id as string;
    s = settle(cast(s, "p1", "Ertai Resurrected"), (req) =>
      req.intent === "triggerMode" ? ["0"] : req.type === "pick" && req.options.includes(cub) ? [cub] : undefined,
    );
    expect(idsOf(s, "p2", "graveyard", "Bear Cub")).toHaveLength(1);
    expect(s.players.p2?.hand).toHaveLength(1);
  });

  it("Mogis: not a creature below seven devotion; 2 damage to each opponent at their upkeep unless they sacrifice a creature", () => {
    let s = scenario({ p1: { battlefield: ["Mogis, God of Slaughter"] } });
    const mogis = idOf(s, "p1", "battlefield", "Mogis, God of Slaughter");
    expect(chars(s, mogis).types).not.toContain("Creature");
    s = settle(advanceUntil(s, (x) => x.turn.active === "p2" && x.turn.step === "draw"));
    expect(s.players.p2?.life).toBe(18);
  });

  it("Thada Adel: combat damage exiles an artifact card from that player's library, playable this turn", () => {
    let s = scenario({
      p1: { battlefield: ["Thada Adel, Acquisitor"] },
      p2: { library: ["Forest", "Tricorder", "Forest"] },
    });
    s = settleNoBlocks(attack(s, [idOf(s, "p1", "battlefield", "Thada Adel, Acquisitor")]));
    s = settle(advanceUntil(s, (x) => x.turn.step === "main2"));
    const tricorder = s.exile.find((id) => nameOf(s, id) === "Tricorder") as string;
    expect(tricorder).toBeDefined();
    expect(namesIn(s, s.players.p2?.library).sort()).toEqual(["Forest", "Forest"]);
    expect(legalActions(s, "p1").some((a) => a.type === "cast" && a.card === tricorder)).toBe(false);
  });

  it("Rishkar: counters on up to two creatures; your creatures with counters tap for {G}", () => {
    let s = scenario({ p1: { battlefield: [...lands("Forest", 3), "Bear Cub"], hand: ["Rishkar, Peema Renegade"] } });
    const cub = idOf(s, "p1", "battlefield", "Bear Cub");
    s = settle(cast(s, "p1", "Rishkar, Peema Renegade"), (req) =>
      req.type === "pick" && req.options.includes(cub) ? [cub] : undefined,
    );
    expect(s.objects[cub]?.counters["+1/+1"]).toBe(1);
    expect(chars(s, cub).abilities.some((a) => a.kind === "mana")).toBe(true);
  });
});
