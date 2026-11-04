/** Star Trek — red cards (lot A). */
import { msg } from "@mtgx/engine";
import {
  activated,
  amount,
  type CardScript,
  CREATURE_YOU_CONTROL,
  chapter,
  cond,
  FEDERATION,
  fx,
  INSTANT_SORCERY,
  investigate,
  KLINGON_WARRIOR,
  manaAbility,
  modal,
  mode,
  newPlanet,
  OFFICER,
  OTHER_CREATURE_YOU_CONTROL,
  oneOrMore,
  ref,
  STRANGE_NEW_WORLDS,
  spell,
  staticAbility,
  TOTAL_POWER_8,
  TREASURE,
  target,
  triggered,
  triggeredModal,
  when,
  whenYouAttackWithPower8,
} from "./common";

const NONCREATURE_SPELL = { notTypes: ["Creature" as const] };
/** "The second time this ability has resolved this turn" (`countResolution`). */
const SECOND_TIME = cond.all(cond.v("n", 2), cond.not(cond.v("n", 3)));

/** Captain James T. Kirk: "choose one. If you have no cards in hand, choose one or more instead". */
const KIRK_MODES = oneOrMore(
  { label: "Discard a card, then draw a card", effects: [fx.discard(1), fx.draw(1)] },
  { label: "An Officer", effects: [fx.createTokens(OFFICER)] },
  { label: "Your creatures get +1/+0", effects: [fx.pumpAll(CREATURE_YOU_CONTROL, 1, 0)] },
).map((m) => ((m.chosen ?? 1) > 1 ? { ...m, condition: cond.handAtMost(ref.you, 0) } : m));

export const RED: Record<string, CardScript> = {
  "Academy Instructor": {
    abilities: [
      staticAbility(
        "self",
        { power: 1 },
        { per: { subtype: "Officer", token: true, controller: "you" }, label: "+1/+0 per Officer token" },
      ),
      triggered(when.castSpell("you", NONCREATURE_SPELL), [fx.createTokens(OFFICER)], { label: "Noncreature spell: an Officer" }),
    ],
  },
  "Beckett Mariner, Impetuous Ensign": {
    // First strike: read from the text.
    abilities: [
      triggered(
        when.tapsSelf,
        [
          fx.counters(ref.self, "promotion", 1),
          ...fx.when(
            cond.counterAtLeast("promotion", 3),
            fx.removeCounters(ref.self, amount.countersOn(ref.self, "promotion"), "promotion"),
            fx.damage(2, ref.eachOpponent),
          ),
        ],
        { label: "Reckless Behavior: promotion counter; at three, 2 damage to each opponent" },
      ),
    ],
  },
  "Boarding Action": {
    // Beam me up: read from the text.
    spell: spell([], [fx.createTokens(KLINGON_WARRIOR)]),
  },
  "Cantankerous Captain": {
    abilities: [
      triggered(
        when.yourCombat,
        [fx.pump(ref.target(), 1, 0), ...fx.when(TOTAL_POWER_8, fx.pump(ref.target(), 0, 0, ["menace"]))],
        { targets: [target.creature("t", { controller: "you" })], label: "+1/+0, and menace at total power 8+" },
      ),
    ],
  },
  "Captain James T. Kirk": {
    abilities: [when.entersSelf, when.attacksSelf].map((trigger) => triggeredModal(trigger, KIRK_MODES)),
  },
  "Captain Michael Burnham": {
    // Trample: read from the text.
    abilities: [
      triggered(
        when.landfall,
        [fx.damage(1, ref.eachOpponent), fx.countResolution("n"), ...fx.when(SECOND_TIME, fx.addCounters(ref.self, 1))],
        { label: "Landfall: 1 damage to each opponent (a +1/+1 counter the second time)" },
      ),
    ],
  },
  "Captain's Tutelage": {
    enchant: { filter: { types: ["Creature"] }, label: "creature" },
    abilities: [
      triggered(when.entersSelf, [fx.pump(ref.attached, 0, 0, ["firstStrike"])], { label: "First strike until end of turn" }),
      staticAbility("attached", { power: 2 }, { label: "+2/+0" }),
    ],
  },
  "D-7 Battle Cruiser": {
    stationAbilities: {
      3: [
        triggered(
          when.yourCombat,
          [
            fx.createTokens(KLINGON_WARRIOR, 1, undefined, "k"),
            fx.delayed([fx.sacrificeIt(ref.target("k"))], { k: ref.stored("k") }),
          ],
          {
            label: "A Klingon Warrior, sacrificed at the end step",
          },
        ),
      ],
    },
  },
  "Dahar Master": {
    abilities: [
      triggered(
        when.entersSelf,
        [
          fx.sacrifice(ref.you, { notTypes: ["Land"], other: true }, 1, { optional: true, store: "s" }),
          ...fx.when(cond.v("s"), fx.reflexive([target.any()], [fx.damage(2, ref.target())])),
        ],
        { label: "May sacrifice another nonland permanent: 2 damage" },
      ),
    ],
  },
  "Dominion Infiltration": {
    spell: spell(
      [{ ...target.creature("t", { controller: "opponent" }), countX: true }],
      [fx.copyToken(ref.target(), { addKeywords: ["changeling", "haste"], exileAtEndStep: true })],
    ),
  },
  "Encounter the Unknown": {
    spell: modal(
      mode("Come in Peace: exile the top two, play them until the end of your next turn", [], [fx.impulse(2, "yourNextTurn")]),
      mode(
        "Shoot to Kill: 2 damage to each creature and each player",
        [],
        [fx.damageAll(2, { types: ["Creature"] }, ref.eachPlayer)],
      ),
    ),
  },
  "Erica Ortegas, Plucky Pilot": {
    // Haste: read from the text.
    abilities: [
      triggered(
        when.tapsSelf,
        [
          fx.pickFromZone(
            "hand",
            { types: ["Land"] },
            { to: "battlefield" },
            { min: 0, store: "l", prompt: "A land from your hand" },
          ),
          ...fx.when(
            cond.v("l"),
            fx.delayed([
              fx.chooseAmong(ref.permanentsOf(ref.you, { types: ["Land"] }), ref.you, "r", { prompt: "A land to return" }),
              fx.toHand(ref.stored("r")),
            ]),
          ),
        ],
        { label: "Becomes tapped: a land from your hand (a land returns at the end step)" },
      ),
    ],
  },
  "Exploratory Mission": {
    abilities: [
      triggered(
        when.landfall,
        [
          fx.counters(ref.self, "quest", 1),
          fx.exileUntil({ notTypes: ["Land"] }, "e"),
          fx.grantPlay(ref.stored("e")),
          ...fx.when(cond.counterAtLeast("quest", 5), fx.addMana("R", "R")),
        ],
        { label: "Landfall: quest counter, play the next nonland card this turn ({R}{R} at five)" },
      ),
    ],
  },
  "Genesis Effect": {
    spell: spell(
      [target.creature("c"), target.permanent("l", ["Land"], { controller: "you" }, "land you control")],
      [fx.damage(6, ref.target("c")), fx.destroy(ref.target("l")), newPlanet()],
    ),
  },
  "Infinite Diversity": {
    spell: spell(
      [target.cardInGraveyard("t", INSTANT_SORCERY, "you", "instant or sorcery card in your graveyard")],
      [
        fx.exileCard(ref.target(), { name: "c" }),
        ...fx.repeat(FEDERATION, fx.castCopiesFree([ref.stored("c")], 999)),
        fx.exileOnResolve,
      ],
    ),
  },
  "Khaaaaaaaaaaaannn!": {
    spell: spell([target.creature()], [fx.exileIfDies(ref.target()), fx.damage(amount.plus(amount.x, amount.x), ref.target())]),
  },
  "Khan, Despot by Design": {
    // Trample: read from the text.
    abilities: [
      triggered(when.entersSelf, [fx.damageAll(1, { types: ["Creature"], controller: "opponent" }, ref.eachOpponent)], {
        label: "1 damage to each opponent and each of their creatures",
      }),
    ],
  },
  "La'An Noonien-Singh, Security": {
    abilities: [
      whenYouAttackWithPower8([fx.pump(ref.target(), 0, 0, ["cantBlock"])], {
        targets: [target.creature()],
        label: "Total power 8+: a creature can't block",
      }),
    ],
  },
  "Munitions Enthusiast": {
    // Trample: read from the text.
    abilities: [triggered(when.diesSelf, [fx.damage(1, ref.target())], { targets: [target.any()], label: "1 damage" })],
  },
  "The Naked Time": {
    abilities: [
      chapter([1], [fx.search({ types: ["Land"], basic: true, subtype: "Mountain" }, { to: "battlefield", tapped: true })]),
      chapter(
        [2],
        [
          fx.emblem(
            "The Naked Time",
            msg(
              "Whenever a creature you control enters this turn, put a +1/+1 counter on it and it gains haste until end of turn.",
            ),
            [
              triggered(
                when.enters(CREATURE_YOU_CONTROL),
                [fx.addCounters(ref.eventObject, 1), fx.pump(ref.eventObject, 0, 0, ["haste"])],
                {
                  label: "A creature of yours enters: +1/+1 counter and haste",
                },
              ),
            ],
            false,
            true,
          ),
        ],
      ),
      chapter([3], [fx.sacrifice(ref.you, { types: ["Land"] })]),
    ],
  },
  "Pah-Wraith": {
    // First strike, haste: read from the text.
    abilities: [
      triggered(when.attacksSelf, [fx.pumpAll(CREATURE_YOU_CONTROL, STRANGE_NEW_WORLDS, 0)], {
        label: "Strange new worlds: your creatures get +X/+0",
      }),
    ],
  },
  "Perils of the Past": {
    spell: modal(
      mode("Use the Relic: +3/+2", [target.creature()], [fx.pump(ref.target(), 3, 2)]),
      mode(
        "Destroy the Relic: destroy an artifact",
        [target.permanent("a", ["Artifact"], {}, "artifact")],
        [fx.destroy(ref.target("a"))],
      ),
    ),
  },
  "Planetary Bombardment": {
    spell: spell(
      [target.creature()],
      fx.ifElse(cond.creaturesDied(1), [fx.damage(4, ref.target())], [fx.damage(2, ref.target())]),
    ),
  },
  "Planetary Patrol": {
    abilities: [triggered(when.landfall, [fx.pump(ref.self, 1, 1)], { label: "Landfall: +1/+1" })],
  },
  "Plasma Cascade": {
    spell: spell(
      [target.any()],
      [fx.damage(3, ref.target()), fx.discard(1, ref.you, { optional: true, store: "d" }), ...fx.when(cond.v("d"), fx.draw(1))],
    ),
  },
  "Quark, Humble Proprietor": {
    abilities: [
      staticAbility(
        { subtype: "Treasure", token: true, controller: "you" },
        { addKeywords: ["cantBeSacrificed"] },
        { label: "You can't sacrifice Treasure tokens" },
      ),
      triggered({ on: "step", step: "upkeep", whose: "any" }, [fx.createTokens(TREASURE)], { label: "Each upkeep: a Treasure" }),
    ],
  },
  "Ravenous Cosmozoan": {
    // Flying, haste: read from the text.
    costReduction: { generic: amount.countIn("graveyard", { notTypes: ["Creature", "Land"] }) },
  },
  "Reckless Impulse": { spell: spell([], [fx.impulse(2, "yourNextTurn")]) },
  "Red Alert!": {
    costReduction: { generic: 2, condition: cond.controls({ types: ["Creature"], attacking: "you", controller: "opponent" }) },
    spell: spell([], [fx.pumpAll(CREATURE_YOU_CONTROL, 2, 0)]),
  },
  "Sarcophagus, Ship of the Dead": {
    abilities: [
      staticAbility(OTHER_CREATURE_YOU_CONTROL, { power: 1 }, { label: "Your other creatures get +1/+0" }),
      triggered(when.dies({ types: ["Creature"] }), [fx.counters(ref.self, "charge", 1)], {
        condition: cond.not(cond.sourceMatches({ types: ["Creature"] })),
        label: "A creature dies: a charge counter",
      }),
    ],
  },
  "Savvy Profiteer": {
    abilities: [
      manaAbility("R"),
      activated({ mana: "{3}", tap: true, effects: [fx.createTokens(TREASURE)], label: "A Treasure" }),
    ],
  },
  "Silicate Surveyor": {
    // Reach: read from the text.
    abilities: [
      triggered(when.entersSelf, [fx.impulse(1, "yourNextTurn")], {
        label: "Exile the top card, play it until the end of your next turn",
      }),
    ],
  },
  "Starfleet Security": {
    // Haste: read from the text.
    abilities: [
      triggered(when.diesSelf, [investigate()], { condition: cond.yourTurn, label: "Dies during your turn: investigate" }),
    ],
  },
  "Tal Shiar Analyst": {
    abilities: [
      activated({ tap: true, effects: [fx.damage(1, ref.eachOpponent)], label: "1 damage to each opponent" }),
      triggered(when.castSpell("you", NONCREATURE_SPELL), [fx.untap(ref.self)], { label: "Noncreature spell: untaps" }),
    ],
  },
  "Targ Wrangler": {
    // Menace: read from the text.
    abilities: [
      triggered(when.yourEndStep, [fx.sacrifice(ref.you, { notTypes: ["Land"] })], {
        condition: cond.amountAtLeast(amount.turnEvents({ event: "attack", who: "you", self: "source" }), 1),
        label: "It attacked: sacrifice a nonland permanent",
      }),
    ],
  },
  "Tasha Yar, Out of Time": {
    // Haste: read from the text.
    abilities: [
      triggered(when.diesSelf, [fx.impulse(1, "yourNextTurn")], {
        label: "Dies: exile the top card, play it until the end of your next turn",
      }),
      activated({
        mana: "{2}{R}",
        exileSelf: true,
        fromGraveyard: true,
        sorcerySpeed: true,
        effects: [fx.copyToken(ref.selfCard, { sacrificeAtEndStep: true })],
        label: "Exile it from your graveyard: a token copy, sacrificed at the end step",
      }),
    ],
  },
  "Test of Identity": {
    spell: modal(
      mode(
        "I Am Klingon: a Klingon gets +1/+1 and double strike",
        [target.creature("t", { subtype: "Klingon" })],
        [fx.pump(ref.target(), 1, 1, ["doubleStrike"])],
      ),
      mode(
        "I Am Starfleet: discard a card, if you do draw two",
        [],
        [fx.discard(1, ref.you, { store: "d" }), ...fx.when(cond.v("d"), fx.draw(2))],
      ),
    ),
  },
  "Transporter Malfunction": {
    // Beam me up: read from the text.
    spell: spell([target.any()], [fx.damage(3, ref.target())]),
  },
  "Will Riker, First in the Field": {
    abilities: [
      triggered(
        when.yourCombat,
        [
          fx.revealUntilN({ types: ["Land"] }, 2, { to: "battlefield" }, "w"),
          fx.delayedAt("yourEndStep", [fx.sacrificeIt(ref.target("w"))], { w: ref.stored("w") }),
        ],
        { label: "Two lands from your library, sacrificed at your next end step" },
      ),
    ],
  },
  "Worf, Intelligence Contractor": {
    abilities: [
      triggered(
        when.entersSelf,
        [
          fx.gainControl(ref.target()),
          fx.untap(ref.target()),
          fx.modify(ref.target(), { addSubtypes: ["Warrior"], addKeywords: ["haste"] }),
        ],
        {
          targets: [
            {
              ...target.upTo(5, target.creature("t", { controller: "opponent", maxManaValue: 3 })),
              differentPlayers: true,
              label: "creature with mana value 3 or less of each opponent",
            },
          ],
          label: "Gains control of a creature of each opponent until end of turn",
        },
      ),
    ],
  },
  "The Wrath of Khan": {
    abilities: [
      chapter(
        [1],
        // "At the beginning of the next combat this turn, gain control of that creature": control as the chapter
        // resolves (docs/approximations.md).
        [
          fx.damage(4, ref.target()),
          fx.gainControl(ref.target()),
          fx.untap(ref.target()),
          fx.pump(ref.target(), 0, 0, ["haste"]),
        ],
        { targets: [target.creature("t", { controller: "opponent" })] },
      ),
      chapter([2], [fx.exileFromOwnHand(ref.you, "e"), ...fx.when(cond.v("e"), fx.draw(1))]),
      chapter([3], [fx.sacrifice(ref.eachOpponent, { token: false })]),
    ],
  },
};
