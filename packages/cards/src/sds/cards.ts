/** Stardates (SDS) — the cards absent from the catalog. */
import type { ModeDef } from "@mtgx/engine";
import {
  activated,
  altCost,
  amount,
  block,
  blockAbility,
  type CardScript,
  cmp,
  cond,
  eventReplacement,
  fx,
  manaAbility,
  mode,
  ref,
  spell,
  staticAbility,
  TREASURE,
  target,
  targetObj,
  triggered,
  triggeredModal,
  when,
} from "../fdn/common";

const CREATURE_YOU = { types: ["Creature" as const], controller: "you" as const };
const LEGENDARY_PERMANENT = { legendary: true, permanent: true };
/** "Choose up to one —": no mode chosen (no dilemma). */
const NO_MODE: ModeDef = { label: "No mode", targets: [], effects: [], chosen: 0 };

export const CARDS: Record<string, CardScript> = {
  "Flare of Fortitude": {
    castOptions: [
      altCost({
        mana: "{0}",
        condition: cond.all(),
        label: "Sacrifice a nontoken white creature",
        pay: { sacrifice: { filter: { types: ["Creature"], colors: ["W"], token: false }, count: 1 } },
      }),
    ],
    spell: spell(
      [],
      [
        fx.thisTurn({ replacement: { event: "lifeGain", to: "you", modify: { prevent: true } } }),
        fx.thisTurn({ replacement: { event: "lifeLoss", to: "you", modify: { prevent: true } } }),
        fx.pumpAll({ controller: "you", permanent: true }, 0, 0, ["hexproof", "indestructible"]),
      ],
    ),
  },
  "Sisay, Weatherlight Captain": {
    abilities: [
      staticAbility(
        "self",
        { power: 1, toughness: 1 },
        {
          perAmount: amount.colorsAmong({ ...LEGENDARY_PERMANENT, controller: "you", other: true }),
          label: "+1/+1 per color among your other legendary permanents",
        },
      ),
      activated({
        mana: "{W}{U}{B}{R}{G}",
        effects: [
          fx.search({ ...LEGENDARY_PERMANENT, compare: [cmp.manaValue("<", amount.powerOf(ref.self))] }, { to: "battlefield" }),
        ],
        label: "A legendary permanent with mana value less than its power",
      }),
    ],
  },
  "Thada Adel, Acquisitor": {
    abilities: [
      blockAbility(block.landwalk("Island", "Islandwalk")),
      triggered(
        when.combatDamageToPlayer,
        [
          { op: "search", filter: { types: ["Artifact"] }, count: 1, library: ref.eventPlayer, store: "s" },
          fx.exileCard(ref.stored("s"), { name: "x" }),
          fx.shuffle(ref.eventPlayer),
          fx.grantPlay(ref.stored("x")),
        ],
        { label: "Combat damage to a player: exile an artifact from their library, play it this turn" },
      ),
    ],
  },
  "Empress Galina": {
    abilities: [
      activated({
        mana: "{U}{U}",
        tap: true,
        targets: [targetObj("t", LEGENDARY_PERMANENT, "legendary permanent")],
        effects: [fx.gainControl(ref.target(), { indefinitely: true })],
        label: "Gain control of a legendary permanent",
      }),
    ],
  },
  "Arcum Dagsson": {
    abilities: [
      activated({
        tap: true,
        targets: [target.creature("t", { types: ["Artifact"], anyOf: [{ types: ["Creature"] }] })],
        effects: [
          fx.sacrificeIt(ref.target()),
          ...fx.mayFor(
            ref.controllerOf(ref.target()),
            "search for a noncreature artifact",
            fx.search({ types: ["Artifact"], notTypes: ["Creature"] }, { to: "battlefield" }, 1, ref.controllerOf(ref.target())),
          ),
        ],
        label: "Its controller sacrifices an artifact creature, may search for a noncreature artifact",
      }),
    ],
  },
  "Bruvac the Grandiloquent": {
    abilities: [
      eventReplacement({ event: "mill", to: "opponent", modify: { times: 2 }, label: "Opponents mill twice as many cards" }),
    ],
  },
  "Decree of Pain": {
    // Cycling {3}{B}{B}: read from the text.
    spell: spell([], [fx.destroyAll({ types: ["Creature"] }, "d", true), fx.draw(amount.v("d"))]),
    abilities: [
      triggered(when.cycleSelf, [fx.pumpAll({ types: ["Creature"] }, -2, -2)], { label: "Cycled: all creatures get -2/-2" }),
    ],
  },
  "Torbran, Thane of Red Fell": {
    abilities: [
      eventReplacement({
        event: "damage",
        source: { colors: ["R"], controller: "you" },
        to: "opponentSide",
        modify: { add: 2 },
        label: "Your red sources deal 2 more damage to opponents and their permanents",
      }),
    ],
  },
  "Rishkar, Peema Renegade": {
    abilities: [
      triggered(when.entersSelf, [fx.addCounters(ref.target(), 1)], {
        targets: [target.upTo(2, target.creature())],
        label: "A +1/+1 counter on each of up to two creatures",
      }),
      staticAbility(
        { ...CREATURE_YOU, withCounter: "any" },
        { addAbilities: [manaAbility("G")] },
        {
          label: "Your creatures with a counter: {T}: Add {G}",
        },
      ),
    ],
  },
  "Ertai Resurrected": {
    // Flash: read from the text.
    abilities: [
      triggeredModal(when.entersSelf, [
        mode(
          "Counter a spell or ability, its controller draws",
          [{ id: "a", label: "spell, activated or triggered ability", filter: { stackItems: {} } }],
          [fx.counter(ref.target("a")), fx.draw(1, ref.controllerOf(ref.target("a")))],
        ),
        mode(
          "Destroy another creature or planeswalker, its controller draws",
          [target.creatureOrPlaneswalker("d", { other: true })],
          [fx.destroy(ref.target("d")), fx.draw(1, ref.controllerOf(ref.target("d")))],
        ),
        NO_MODE,
      ]),
    ],
  },
  "Jhoira, Weatherlight Captain": {
    abilities: [
      triggered(
        when.castSpell("you", { anyOf: [{ types: ["Artifact"] }, { legendary: true }, { subtype: "Saga" }] }),
        [fx.draw(1)],
        { label: "Historic spell: draw" },
      ),
    ],
  },
  "Captain Sisay": {
    abilities: [
      activated({
        tap: true,
        effects: [fx.search({ legendary: true }, { to: "hand" }, 1, undefined, undefined, undefined, { reveal: true })],
        label: "A legendary card",
      }),
    ],
  },
  "Prosper, Tome-Bound": {
    // Deathtouch: read from the text.
    abilities: [
      triggered(when.yourEndStep, [fx.impulse(1, "yourNextTurn")], {
        label: "Mystic Arcanum: exile the top card, play it until the end of your next turn",
      }),
      triggered({ on: "castSpell", by: "you", fromExile: true }, [fx.createTokens(TREASURE)], {
        label: "Pact Boon: a spell cast from exile, a Treasure",
      }),
      triggered({ on: "playLand", from: ["exile"], whose: "you" }, [fx.createTokens(TREASURE)], {
        label: "Pact Boon: a land played from exile, a Treasure",
      }),
    ],
  },
  "Stella Lee, Wild Card": {
    abilities: [
      triggered(when.castNthSpell(2), [fx.impulse(1, "yourNextTurn")], {
        label: "Second spell: exile the top card, play it until the end of your next turn",
      }),
      activated({
        tap: true,
        activationCondition: cond.amountAtLeast(amount.spellsCastThisTurn, 3),
        targets: [
          target.spell("t", { types: ["Instant", "Sorcery"], controller: "you" }, "instant or sorcery spell you control"),
        ],
        effects: [fx.copySpell(ref.target(), 1)],
        label: "Three spells this turn: copy an instant or sorcery spell of yours",
      }),
    ],
  },
  "Mogis, God of Slaughter": {
    // Indestructible: read from the text.
    abilities: [
      staticAbility(
        "self",
        { setTypes: ["Enchantment"] },
        {
          condition: cond.not(cond.amountAtLeast(amount.plus(amount.devotion("B"), amount.devotion("R")), 7)),
          label: "Not a creature as long as your devotion to black and red is less than seven",
        },
      ),
      triggered(
        { on: "step", step: "upkeep", whose: "opponent" },
        fx.unlessPays(
          ref.eventPlayer,
          { sacrifice: { count: 1, filter: { types: ["Creature"] } } },
          fx.damage(2, ref.eventPlayer),
        ),
        { label: "Each opponent's upkeep: 2 damage unless they sacrifice a creature" },
      ),
    ],
  },
  "Minamo, School at Water's Edge": {
    abilities: [
      manaAbility("U"),
      activated({
        mana: "{U}",
        tap: true,
        targets: [targetObj("t", LEGENDARY_PERMANENT, "legendary permanent")],
        effects: [fx.untap(ref.target())],
        label: "Untap a legendary permanent",
      }),
    ],
  },
};
