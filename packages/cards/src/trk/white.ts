/** Star Trek — white cards (lot A). */
import {
  ARTIFACT_CREATURES_YOU,
  activated,
  amount,
  BASIC_LAND,
  BORG,
  block,
  blockAbility,
  type CardScript,
  CREATURE_OR_SPACECRAFT,
  CREATURE_YOU_CONTROL,
  chapter,
  cond,
  entersWith,
  FEDERATION,
  fx,
  investigate,
  modal,
  mode,
  OFFICER,
  OFFICERS_YOU,
  OTHER_CREATURE_YOU_CONTROL,
  ref,
  STRANGE_NEW_WORLDS,
  spell,
  staticAbility,
  target,
  targetObj,
  triggered,
  triggeredModal,
  when,
  whenYouAttackWithPower8,
} from "./common";

/** "Target artifact or creature you control". */
const ARTIFACT_OR_CREATURE_YOU = { types: ["Artifact" as const, "Creature" as const], controller: "you" as const };

export const WHITE: Record<string, CardScript> = {
  "70,000 Light-Years from Home": {
    spell: spell(
      [targetObj("t", CREATURE_OR_SPACECRAFT, "creature or Spacecraft")],
      [
        fx.exile(ref.target()),
        ...fx.mayFor(
          ref.controllerOf(ref.target()),
          "search for a basic land",
          fx.search(BASIC_LAND, { to: "hand" }, 1, ref.controllerOf(ref.target()), undefined, undefined, { reveal: true }),
        ),
      ],
    ),
  },
  "Andromedan Automatons": {
    abilities: [
      triggered(
        when.entersSelf,
        fx.may(
          "search for cards with this name",
          fx.search({ name: "Andromedan Automatons" }, { to: "hand" }, 99, undefined, undefined, undefined, { reveal: true }),
        ),
        { label: "Any number of cards with this name" },
      ),
    ],
  },
  "Antagonist Incorporator": {
    abilities: [
      staticAbility(
        ARTIFACT_CREATURES_YOU,
        {
          addAbilities: [
            triggered(when.combatDamageToPlayer, fx.mayPay("{1}", "create a Borg", fx.createTokens(BORG)), {
              label: "Combat damage to a player: pay {1} for a Borg",
            }),
          ],
        },
        { label: "Artifact creatures: combat damage, pay {1} for a Borg" },
      ),
    ],
  },
  "Assembly Specialist": {
    abilities: [triggered(when.entersSelf, [fx.createTokens(BORG)], { label: "A 1/1 Borg" })],
  },
  "Brad Boimler, Eager Ensign": {
    // Lifelink: read from the text.
    abilities: [
      triggered(when.tapsSelf, [fx.thisTurn({ replacement: { event: "counters", to: "yourSide", modify: { add: 1 } } })], {
        label: "Becomes tapped: one more counter of each kind this turn",
      }),
    ],
  },
  "Captain Benjamin Sisko": {
    abilities: [
      triggered(when.yourEndStep, [fx.createTokens(OFFICER, amount.turnEvents({ event: "dilemma", who: "you" }))], {
        label: "An Officer for each dilemma faced this turn",
      }),
      activated({
        mana: "{2}{W}{U}{B}{R}{G}",
        tap: true,
        effects: [
          fx.exileTop(ref.you, 5, "e"),
          fx.castNow(ref.stored("e"), { free: true, many: true, maxManaValue: amount.count(OFFICERS_YOU) }),
        ],
        label: "Exile five: cast spells with mana value up to your Officers for free",
      }),
    ],
  },
  "Captain Jean-Luc Picard": {
    abilities: [
      staticAbility(OTHER_CREATURE_YOU_CONTROL, { power: 1, toughness: 1 }, { label: "Your other creatures +1/+1" }),
      triggered(
        when.castSpell("you", { anyOf: [{ types: ["Creature"] }, { subtype: "Spacecraft" }] }),
        [fx.createTokens(OFFICER)],
        { label: "Creature or Spacecraft spell: an Officer" },
      ),
      activated({
        tapOthers: { filter: OFFICERS_YOU, count: 7, includeSelf: true },
        effects: [fx.search({ subtype: "Spacecraft" }, { to: "battlefield", counters: { kind: "charge", n: 7 } })],
        label: "Tap seven Officers: a Spacecraft with seven charge counters",
      }),
    ],
  },
  "Command Decision": {
    spell: modal(
      mode("Destroy a creature with power 4 or greater", [target.creature("t", { minPower: 4 })], [fx.destroy(ref.target())]),
      mode("Draw a card", [], [fx.draw(1)]),
    ),
  },
  "Command Subadjunct": {
    abilities: [
      staticAbility(ARTIFACT_CREATURES_YOU, { addKeywords: ["vigilance"] }, { label: "Artifact creatures have vigilance" }),
    ],
  },
  "Conquest Mission": {
    abilities: [
      triggered(
        when.enters({ types: ["Artifact"], controller: "you", token: false }),
        [
          fx.counters(ref.self, "quest", 1),
          ...fx.ifElse(cond.counterAtLeast("quest", 6), [fx.createTokens(BORG, 2)], [fx.createTokens(BORG)]),
        ],
        { label: "Quest counter and a Borg (two at six counters)" },
      ),
    ],
  },
  "Deanna Troi, Psychic Counsel": {
    abilities: [
      entersWith({ affects: OTHER_CREATURE_YOU_CONTROL, counters: 1, label: "Your other creatures enter with a +1/+1 counter" }),
    ],
  },
  "DOT-7 Repair Squad": {
    abilities: [
      activated({
        mana: "{1}{W}",
        targets: [target.creature()],
        effects: [fx.untap(ref.target())],
        sorcerySpeed: true,
        oncePerTurn: true,
        label: "Untap a creature",
      }),
    ],
  },
  "Emergency Medical Hologram": {
    abilities: [
      triggered(when.entersSelf, [fx.addCounters(ref.target(), 1), fx.gainLife(1)], {
        targets: [target.creature()],
        label: "+1/+1 counter, 1 life",
      }),
    ],
  },
  "Excalbian Gamemaster": {
    abilities: [
      triggered(when.entersSelf, [fx.createTokens(OFFICER, STRANGE_NEW_WORLDS)], {
        label: "Strange new worlds: an Officer per differently named land",
      }),
      triggered(when.dies(CREATURE_YOU_CONTROL), [fx.addCounters(ref.target(), 1)], {
        targets: [target.creature("t", { controller: "you" })],
        label: "A creature of yours dies: +1/+1 counter",
      }),
    ],
  },
  "Federation Field Medic": {
    abilities: [
      triggeredModal(when.entersSelf, [
        mode(
          "+1/+1 counter and vigilance",
          [target.creature()],
          [fx.addCounters(ref.target(), 1), fx.pump(ref.target(), 0, 0, ["vigilance"])],
        ),
        mode(
          "Draw a card if you control a permanent with a counter",
          [],
          [...fx.when(cond.controls({ withCounter: "any" }), fx.draw(1))],
        ),
      ]),
    ],
  },
  "Federation Resupply": {
    // Beam me up: read from the text.
    spell: spell(
      [],
      [
        fx.search(
          { anyOf: [{ subtype: "Aura" }, { subtype: "Equipment" }, { subtype: "Spacecraft" }] },
          { to: "hand" },
          1,
          undefined,
          undefined,
          undefined,
          {
            reveal: true,
          },
        ),
      ],
    ),
  },
  "Free Borg Revolutionaries": {
    // Basic landcycling: read from the text.
    abilities: [triggered(when.entersSelf, [fx.pumpAll(CREATURE_YOU_CONTROL, 1, 1)], { label: "Your creatures get +1/+1" })],
  },
  "Ghost of Illyria": {
    abilities: [
      triggered(
        when.entersSelf,
        [fx.exileCard(ref.target(), { name: "k" }), fx.delayed([fx.toBattlefield(ref.target("k"))], { k: ref.stored("k") })],
        {
          targets: [
            target.upTo(1, target.nonland("t", { controller: "you", other: true }, "other nonland permanent you control")),
          ],
          label: "Exiles a permanent of yours (it returns at the end step)",
        },
      ),
    ],
  },
  "Hologram Janeway": {
    abilities: [
      whenYouAttackWithPower8([fx.addCounters(ref.target(), 1)], {
        targets: [target.creature()],
        label: "Total power 8+: +1/+1 counter",
      }),
    ],
  },
  "Malfunctioning Holodeck": {
    // Ward {2}: read from the text.
    abilities: [
      triggered(when.entersSelf, [fx.exileUntilLeaves(ref.target())], {
        targets: [target.nonland("t", { controller: "opponent" }, "nonland permanent an opponent controls")],
        label: "Exiles a nonland permanent until it leaves",
      }),
    ],
  },
  "The Measure of a Man": {
    abilities: [
      chapter([1], [fx.exileCard(ref.target(), { name: "measured" }), fx.link(ref.stored("measured"))], {
        targets: [
          target.upTo(1, targetObj("t", { types: ["Artifact", "Creature"], token: false }, "nontoken artifact or creature")),
        ],
      }),
      chapter([2], [investigate()]),
      chapter([3], [fx.toBattlefield(ref.linked), fx.gainLife(2)]),
    ],
  },
  "Miles O'Brien, Transporter Ops": {
    abilities: [
      triggered(when.entersSelf, [fx.toHand(ref.target())], {
        targets: [
          target.upTo(1, targetObj("t", { ...ARTIFACT_OR_CREATURE_YOU, other: true }, "other creature or artifact you control")),
        ],
        label: "Returns a creature or artifact of yours to hand",
      }),
      triggered(when.eachEndStep, [fx.draw(1)], {
        condition: cond.amountAtLeast(
          amount.turnEvents({ event: "zone", who: "you", byOwner: true, from: "battlefield", to: "hand" }),
          1,
        ),
        label: "A permanent returned to your hand this turn: draw",
      }),
    ],
  },
  "The Needs of the Many": {
    additionalCost: { sacrifice: { filter: { types: ["Creature"] }, count: 1 } },
    spell: spell(
      [],
      [
        fx.pumpAll(CREATURE_YOU_CONTROL, 0, 0, ["hexproof", "indestructible"]),
        fx.thisTurn({ hexproof: true }),
        fx.thisTurn({ replacement: { event: "damage", to: "you", modify: { prevent: true } } }),
        fx.exileOnResolve,
      ],
    ),
  },
  "Oberth-Class Starship": {
    abilities: [
      triggered(
        when.entersSelf,
        [
          fx.search({ types: ["Land"], basic: true, subtype: "Plains" }, { to: "hand" }, 1, undefined, undefined, undefined, {
            reveal: true,
          }),
        ],
        { label: "A basic Plains" },
      ),
    ],
  },
  "Pet Sehlat": { abilities: [blockAbility(block.notAttackAlone)] },
  "Picard, Leading by Example": {
    abilities: [
      activated({
        mana: "{1}",
        tap: true,
        targets: [target.creature("t", { other: true })],
        effects: [fx.pump(ref.target(), amount.powerOf(ref.self), amount.powerOf(ref.self))],
        sorcerySpeed: true,
        label: "Another creature gets +X/+X (Picard's power)",
      }),
    ],
  },
  "Primary Unimatrix Adjunct": {
    abilities: [
      staticAbility(
        ARTIFACT_CREATURES_YOU,
        { addKeywords: ["doubleStrike"] },
        { label: "Artifact creatures have double strike" },
      ),
    ],
  },
  "Pure Energy": {
    // Beam me up: read from the text.
    spell: spell([target.between(1, 2, target.creature())], [fx.countersDivided(2, ref.target())]),
  },
  "Rutherford, Upgraded Ensign": {
    abilities: [
      triggered(when.entersSelf, [fx.lookAtTop(6, { filter: { types: ["Artifact"] }, rest: "bottom" })], {
        label: "An artifact among the top six",
      }),
      triggered(when.castSpell("you", { subtype: "Spacecraft" }), [fx.addCounters(ref.target(), 1)], {
        targets: [target.creature()],
        label: "Spacecraft spell: +1/+1 counter",
      }),
    ],
  },
  "Saavik, Stoic Student": {
    abilities: [
      triggered(when.entersSelf, [fx.damage(FEDERATION, ref.target())], {
        targets: [target.creature("t", { controller: "opponent", anyOf: [{ attacking: true }, { blocking: true }] })],
        label: "Federation: X damage to an attacking or blocking creature",
      }),
    ],
  },
  "Set Phasers to . . .": {
    spell: modal(
      mode("Stun: tap and a stun counter", [target.creature()], [fx.tap(ref.target()), fx.counters(ref.target(), "stun")]),
      mode("Kill: 3 damage to an attacking creature", [target.creature("t", { attacking: true })], [fx.damage(3, ref.target())]),
    ),
  },
  "Shields Up!": {
    spell: spell(
      [targetObj("t", ARTIFACT_OR_CREATURE_YOU, "artifact or creature you control")],
      [
        fx.pump(ref.target(), 0, 0, ["hexproof", "indestructible"]),
        ...fx.when(cond.targetMatches("t", { types: ["Creature"] }), fx.addCounters(ref.target(), 1)),
      ],
    ),
  },
  "Shuttle Ace": {
    abilities: [
      staticAbility("self", { addKeywords: ["flying"] }, { condition: cond.yourTurn, label: "Flying during your turn" }),
      triggered(when.tapsSelf, [fx.gainLife(2)], { label: "Becomes tapped: 2 life" }),
    ],
  },
  "Sulu, Space Swashbuckler": {
    abilities: [
      triggered(when.tapsSelf, [fx.draw(1)], {
        condition: cond.any(
          cond.amountAtLeast(amount.turnEvents({ event: "zone", who: "you", to: "battlefield", subtype: "Equipment" }), 1),
          cond.amountAtLeast(amount.turnEvents({ event: "zone", who: "you", to: "battlefield", subtype: "Spacecraft" }), 1),
        ),
        label: "Becomes tapped after an Equipment or Spacecraft entered: draw",
      }),
    ],
  },
  "Tactical Officer": {
    abilities: [
      whenYouAttackWithPower8([fx.addCounters(ref.self, 1), fx.untap(ref.self)], {
        label: "Total power 8+: +1/+1 counter and untaps",
      }),
    ],
  },
  "Test of Conviction": {
    spell: modal(
      mode("Battle Stations: a +1/+1 counter on each of your creatures", [], [fx.addCountersAll(CREATURE_YOU_CONTROL, 1)]),
      mode(
        "Begin Negotiations: the opponent draws one, you draw two",
        [target.player("t", "opponent")],
        [fx.draw(1, ref.target()), fx.draw(2)],
      ),
    ),
  },
  "There's Coffee in that Nebula": {
    // Beam me up: read from the text.
    spell: spell(
      [],
      [
        fx.lookAtTop(5, {
          filter: { anyOf: [{ subtype: "Plains" }, { notTypes: ["Land"], permanent: true, maxManaValue: 3 }] },
          rest: "bottom",
        }),
      ],
    ),
  },
  "Troubling Tribbles": {
    abilities: [
      staticAbility("self", { addKeywords: ["cantBlock"] }, { label: "Can't block" }),
      triggered(when.yourUpkeep, [fx.copyToken(ref.self)], { label: "A token copy of it" }),
    ],
  },
  "Una Chin-Riley, Number One": {
    abilities: [
      whenYouAttackWithPower8([fx.pump(ref.target(), 2, 0, ["firstStrike"])], {
        targets: [target.creature("t", { attacking: true })],
        label: "Total power 8+: an attacker gets +2/+0 and first strike",
      }),
    ],
  },
  "U.S.S. Enterprise-A, Free Spirit": {
    // Ward {2} and station: read from the text.
    abilities: [triggered(when.entersSelf, [fx.createTokens(OFFICER, 3)], { label: "Three Officers" })],
  },
  "U.S.S. Excelsior, Cutting Edge": {
    abilities: [
      triggered(when.entersSelf, [fx.destroy(ref.target())], {
        targets: [target.creature("t", { controller: "opponent", tapped: true })],
        label: "Destroys a tapped creature",
      }),
    ],
  },
  "Vexing Drone": {
    abilities: [
      triggered(when.entersSelf, [fx.tap(ref.target())], {
        targets: [target.creature("t", { controller: "opponent" })],
        label: "Taps an opposing creature",
      }),
    ],
  },
};
