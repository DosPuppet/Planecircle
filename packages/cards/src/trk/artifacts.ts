/** Star Trek — colorless cards and lands (lot A). */
import type { CardScript, ManaType } from "@mtgx/engine";
import {
  activated,
  amount,
  BASIC_LAND,
  CREATURE_YOU_CONTROL,
  cond,
  entersWith,
  FEDERATION,
  FOOD,
  fx,
  manaAbility,
  mode,
  newPlanet,
  OFFICER,
  ref,
  staticAbility,
  target,
  triggered,
  triggeredModal,
  when,
} from "./common";

/** Planet duals: "This land enters tapped. When this land enters, you gain 1 life. {T}: Add [a] or [b]." */
const planet = (a: ManaType, b: ManaType): CardScript => ({
  abilities: [
    entersWith({ tapped: true }),
    triggered(when.entersSelf, [fx.gainLife(1)], { label: "1 life" }),
    manaAbility([a, b]),
  ],
});

/**
 * Outposts: "This land enters tapped unless you control two or more other lands. When this land enters untapped,
 * choose one — • [first]; • Surveil 1. {T}: Add [color]."
 */
const outpost = (color: ManaType, first: ReturnType<typeof mode>): CardScript => ({
  abilities: [
    entersWith({
      tapped: true,
      condition: cond.not(cond.controls({ types: ["Land"], other: true }, 2)),
      label: "Tapped, unless with two other lands",
    }),
    {
      ...triggeredModal(when.entersSelf, [first, mode("Surveil 1", [], [fx.surveil(1)])]),
      triggerCondition: cond.sourceMatches({ tapped: false }),
    },
    manaAbility(color),
  ],
});

/** Anomalies: "{T}: Add {C}. [cost], {T}, Sacrifice this land: [effects]. Create a tapped Planet land token named New Planet." */
const anomaly = (
  mana: string,
  effects: Parameters<typeof activated>[0]["effects"],
  label: string,
  targets = [] as Parameters<typeof activated>[0]["targets"],
): CardScript => ({
  abilities: [
    manaAbility("C"),
    activated({ mana, tap: true, sacrifice: true, targets, effects: [...effects, newPlanet()], label }),
  ],
});

export const ARTIFACTS: Record<string, CardScript> = {
  // --- Artifacts ---------------------------------------------------------------
  "Class-F Shuttlecraft": { abilities: [manaAbility(["W", "U", "B", "R", "G"])] },
  Combadge: {
    // Equip {2}: read from the text. "With a Communicator attached": with an Equipment attached (approximations).
    abilities: [
      triggered(when.castSelf, [fx.copySpell(ref.self, 1)], { label: "Copy this spell" }),
      staticAbility(
        "attached",
        {
          addAbilities: [
            triggered(when.attacksSelf, [fx.pump(ref.self, 0, 0, ["unblockable"])], {
              triggerCondition: cond.controls({ types: ["Creature"], other: true, equipped: true }),
              label: "Attacks with another equipped creature: can't be blocked",
            }),
          ],
        },
        { label: "Attacks with another creature with a Communicator: can't be blocked" },
      ),
    ],
  },
  "Crystalline Entity": {
    // Flying: read from the text.
    abilities: [
      triggered(when.entersSelf, [fx.destroyAll({ types: ["Creature"], notTypes: ["Artifact"] })], {
        condition: cond.wasCast,
        label: "Cast: destroys all nonartifact creatures",
      }),
    ],
  },
  "Cybernetic Specialist": {
    abilities: [
      triggered(when.entersSelf, [fx.surveil(1)], { label: "Surveil 1" }),
      activated({
        mana: "{1}",
        tap: true,
        targets: [target.cardInGraveyard("t", {}, "you", "card in your graveyard")],
        effects: [fx.moveTo(ref.target(), { to: "libraryBottom" })],
        label: "A card from your graveyard to the bottom of your library",
      }),
    ],
  },
  "Deep Space 9": {
    abilities: [when.entersSelf, when.yourUpkeep].map((trigger) =>
      triggered(trigger, [fx.exileTop(ref.you, 4, "e"), fx.toBattlefield(ref.filtered(ref.stored("e"), { permanent: true }))], {
        label: "Exile the top four: the permanent cards onto the battlefield",
      }),
    ),
    stationAbilities: {
      9: [staticAbility(CREATURE_YOU_CONTROL, { power: 3, toughness: 3 }, { label: "Your creatures get +3/+3" })],
    },
  },
  "Engineered Explosives": {
    abilities: [
      entersWith({ counters: amount.colorsSpent, counterKind: "charge", label: "Sunburst: a charge counter per color spent" }),
      activated({
        mana: "{2}",
        sacrifice: true,
        effects: [
          fx.destroyAll({
            notTypes: ["Land"],
            permanent: true,
            compare: [{ what: "manaValue", cmp: "=", to: amount.lkiCounters("charge") }],
          }),
        ],
        label: "Destroy each nonland permanent with mana value equal to its charge counters",
      }),
    ],
  },
  "Isolinear Processor": {
    abilities: [
      manaAbility("C", 1, { restriction: { spell: { types: ["Artifact"] }, abilityOfSource: { types: ["Artifact"] } } }),
      activated({ mana: "{2}", tap: true, effects: fx.loot(), label: "Draw, then discard" }),
    ],
  },
  Replicator: {
    abilities: [
      triggered(when.entersSelf, [fx.createTokens(FOOD)], { label: "A Food" }),
      activated({
        mana: "{2}",
        tap: true,
        targets: [target.permanent("t", [], { token: true, controller: "you" }, "token you control")],
        effects: [fx.copyToken(ref.target(), { tapped: true })],
        label: "A tapped token copy of a token of yours",
      }),
    ],
  },
  Sickbay: {
    abilities: [
      triggered(when.enters(CREATURE_YOU_CONTROL), [fx.gainLife(1)], { label: "A creature of yours enters: 1 life" }),
      triggered(when.yourCombat, [fx.addCounters(ref.target(), amount.plus(1, amount.lifeGainedThisTurn))], {
        targets: [target.creature("t", { controller: "you" })],
        label: "1 + the life gained this turn in +1/+1 counters",
      }),
    ],
  },
  "Tea, Earl Grey, Hot": {
    abilities: [
      triggered(when.entersSelf, [fx.draw(1)], { label: "Draw a card" }),
      activated({
        modal: true,
        mana: "{2}",
        tap: true,
        sacrifice: true,
        targets: [target.player("t", "opponent")],
        effects: [fx.damage(2, ref.target())],
        label: "2 damage to an opponent",
      }),
      activated({ modal: true, mana: "{2}", tap: true, sacrifice: true, effects: [fx.gainLife(3)], label: "You gain 3 life" }),
    ],
  },
  Tricorder: {
    // Equip {1}: read from the text.
    abilities: [
      staticAbility("attached", { power: 1, toughness: 1 }, { label: "+1/+1" }),
      triggered(when.attacks({ attached: "host" }), [fx.surveil(1)], { label: "The equipped creature attacks: surveil 1" }),
    ],
  },
  "Type-2 Phaser": {
    // Equip {3}: read from the text.
    abilities: [
      triggered(when.entersSelf, [fx.tap(ref.target()), fx.counters(ref.target(), "stun")], {
        targets: [target.creature("t", { controller: "opponent" })],
        label: "Taps and stuns an opposing creature",
      }),
      staticAbility("attached", { power: 3 }, { label: "+3/+0" }),
    ],
  },
  "U.S.S. Cerritos, Following Up": {
    abilities: [triggered(when.entersSelf, [fx.createTokens(OFFICER, 2)], { label: "Two Officers" })],
  },
  "U.S.S. Enterprise-D, Galaxy-Class": {
    abilities: [
      triggered(when.countersPut("self", "charge", true), [fx.impulse(1)], {
        label: "Charge counters for the first time this turn: exile the top card, play it this turn",
      }),
    ],
  },
  "Warp Core": {
    abilities: [
      triggered(
        when.entersSelf,
        fx.may(
          "search for a basic land",
          fx.search(BASIC_LAND, { to: "hand" }, 1, undefined, undefined, undefined, { reveal: true }),
        ),
        { label: "May search for a basic land" },
      ),
      activated({
        mana: "{1}",
        tap: true,
        sorcerySpeed: true,
        targets: [target.permanent("t", [], { subtype: "Spacecraft" }, "Spacecraft")],
        effects: [fx.counters(ref.target(), "charge", 2)],
        label: "Two charge counters on a Spacecraft",
      }),
    ],
  },

  // --- Lands -------------------------------------------------------------------
  Andoria: planet("U", "R"),
  Bajor: planet("R", "W"),
  "Cardassia Prime": planet("W", "B"),
  "Earth, Sector 001": planet("G", "U"),
  Ferenginar: planet("B", "G"),
  Orion: planet("R", "G"),
  "Qo'noS": planet("B", "R"),
  Risa: planet("G", "W"),
  Romulus: planet("U", "B"),
  Vulcan: planet("W", "U"),
  "Federation Outpost": outpost("W", mode("You gain 2 life", [], [fx.gainLife(2)])),
  "Ni'Var Science Academy": outpost(
    "U",
    mode("A creature gains flying", [target.creature()], [fx.pump(ref.target(), 0, 0, ["flying"])]),
  ),
  "Q Continuum": outpost(
    "G",
    mode("A creature gets +1/+1 and vigilance", [target.creature()], [fx.pump(ref.target(), 1, 1, ["vigilance"])]),
  ),
  "Quark's Bar": outpost("R", mode("1 damage to each opponent", [], [fx.damage(1, ref.eachOpponent)])),
  "The Unicomplex": outpost(
    "B",
    mode(
      "A creature card from your graveyard on top of your library",
      [target.cardInGraveyard("t", { types: ["Creature"] }, "you", "creature card")],
      [fx.moveTo(ref.target(), { to: "libraryTop" })],
    ),
  ),
  "Artificial Anomaly": anomaly("{3}{B}", fx.drain(2), "Drain 2, a New Planet"),
  "Gaseous Anomaly": anomaly("{5}{U}", [fx.draw(2)], "Draw two, a New Planet"),
  "Spatial Anomaly": anomaly("{4}{R}", [fx.damage(2, ref.target())], "2 damage to a creature, a New Planet", [target.creature()]),
  "Subspace Anomaly": anomaly("{4}{W}", [fx.createTokens(OFFICER, 2)], "Two Officers, a New Planet"),
  "Temporal Anomaly": anomaly(
    "{3}{G}",
    [
      fx.mill(4, ref.you, { name: "m" }),
      fx.pickFromZone(
        "graveyard",
        { permanent: true },
        { to: "hand" },
        { min: 0, pool: ref.stored("m"), prompt: "A permanent card" },
      ),
    ],
    "Mill 4, a permanent card, a New Planet",
  ),
  "Unexplored Territory": {
    abilities: [
      manaAbility("C"),
      activated({
        mana: "{1}",
        tap: true,
        sacrifice: true,
        effects: [fx.search(BASIC_LAND, { to: "battlefield", tapped: true })],
        label: "A basic land, tapped",
      }),
    ],
  },
  "Starfleet Academy": {
    abilities: [
      manaAbility("C"),
      activated({
        mana: "{5}",
        tap: true,
        effects: [fx.addManaChoice(FEDERATION)],
        label: "Federation: X mana of one color",
      }),
    ],
  },
};
