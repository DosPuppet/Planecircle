/** Star Trek — multicolored cards (lot A). */
import {
  ARTIFACT_CREATURES_YOU,
  activated,
  amount,
  assimilate,
  type CardScript,
  CREATURE_YOU_CONTROL,
  chapter,
  cond,
  FEDERATION,
  fx,
  investigate,
  KLINGON_WARRIOR,
  kicker,
  mode,
  ref,
  STRANGE_NEW_WORLDS,
  spell,
  staticAbility,
  TREASURE,
  target,
  triggered,
  triggeredModal,
  WORM,
  when,
  whenYouAttackWithPower8,
} from "./common";

const ARTIFACT_OR_CREATURE = { types: ["Artifact" as const, "Creature" as const] };
const WITH_COUNTER_YOU = { types: ["Creature" as const], controller: "you" as const, withCounter: "any" };

/** "Create a 2/1 red Klingon Warrior creature token with haste. Sacrifice it at the beginning of the next end step." */
const KLINGON_FOR_THE_TURN = [
  fx.createTokens(KLINGON_WARRIOR, 1, undefined, "k"),
  fx.delayed([fx.sacrificeIt(ref.target("k"))], { k: ref.stored("k") }),
];

export const MULTI: Record<string, CardScript> = {
  "Borg Cube": {
    costReduction: { generic: amount.count(ARTIFACT_CREATURES_YOU) },
    abilities: [when.entersSelf, when.attacksSelf].map((trigger) =>
      triggered(
        trigger,
        fx.ifElse(
          cond.amountAtLeast(amount.refCount(ref.filtered(ref.linked, { types: ["Creature"] })), 1),
          [
            fx.chooseAmong(ref.filtered(ref.linked, { types: ["Creature"] }), ref.you, "a", {
              anyZone: true,
              prompt: "A creature card to assimilate",
            }),
            assimilate(ref.stored("a")),
          ],
          [fx.exileCard(ref.target(), { name: "x" }), fx.link(ref.stored("x"))],
        ),
        {
          targets: [target.upTo(1, target.creature())],
          label: "Assimilates a creature card exiled with it, otherwise exiles a creature",
        },
      ),
    ),
    stationAbilities: {
      12: [
        staticAbility(
          ARTIFACT_CREATURES_YOU,
          { addKeywords: ["flying"] },
          { label: "Artifact creatures you control have flying" },
        ),
      ],
    },
  },
  "Cleveland Booker, Empath": {
    abilities: [
      triggered(when.landfall, [fx.createTokens(WORM)], { label: "Landfall: a 2/2 Worm that can't block" }),
      activated({ mana: "{8}", effects: [fx.pumpAll(CREATURE_YOU_CONTROL, 2, 0)], label: "Your creatures get +2/+0" }),
    ],
  },
  "Constable Odo": {
    abilities: [
      triggeredModal(when.entersSelf, [
        mode(
          "Tap an opposing creature, two stun counters",
          [target.creature("t", { controller: "opponent" })],
          [fx.tap(ref.target()), fx.counters(ref.target(), "stun", 2)],
        ),
        mode("Investigate twice", [], [investigate(2)]),
      ]),
    ],
  },
  "Dal R'El, Augment Orphan": {
    abilities: [
      triggered(when.landfall, [fx.addManaChoice(1, ["R", "G"])], { label: "Landfall: add {R} or {G}" }),
      activated({
        mana: "{3}",
        sacrificeOther: { filter: { types: ["Land"] } },
        effects: [fx.draw(1)],
        label: "Sacrifice a land: draw",
      }),
    ],
  },
  "Daniels, Temporal Agent": {
    abilities: [
      triggered(when.entersSelf, [fx.toHand(ref.target())], {
        targets: [target.cardInGraveyard("t", { types: ["Creature"] }, "you", "creature card")],
        label: "Returns a creature card to your hand",
      }),
      activated({
        mana: "{2}",
        fromGraveyard: true,
        effects: [fx.moveTo(ref.self, { to: "libraryBottom" }), fx.gainLife(2)],
        label: "Put it from your graveyard on the bottom of your library: 2 life",
      }),
    ],
  },
  "The Doctor, EMH": {
    abilities: [
      triggered(when.entersSelf, [fx.addCounters(ref.target(), 1), fx.addCountersAll(WITH_COUNTER_YOU, 1)], {
        targets: [target.creature()],
        label: "+1/+1 counter, then one on each of your creatures with a counter",
      }),
    ],
  },
  "The Duras Sisters": {
    abilities: [triggered(when.diesSelf, [fx.createTokens(KLINGON_WARRIOR)], { label: "A 2/1 Klingon Warrior with haste" })],
  },
  "D'Vana Tendi, Optimistic Ensign": {
    abilities: [
      activated({
        tap: true,
        targets: [target.permanent("t", [], { other: true }, "another permanent")],
        effects: [fx.untap(ref.target())],
        label: "Untap another permanent",
      }),
      activated({ mana: "{3}", effects: [fx.surveil(1)], label: "Surveil 1" }),
    ],
  },
  "Gowron, Eager for Battle": {
    abilities: [
      triggered(when.dies({ types: ["Creature"], other: true }), [fx.addCounters(ref.self, 1)], {
        label: "Another creature dies: +1/+1 counter",
      }),
      activated({
        sacrificeOther: { filter: { types: ["Creature"] } },
        effects: [
          fx.pump(ref.self, 0, 0, ["trample"]),
          ...fx.when(cond.refMatches(ref.costSacrificed, { subtype: "Klingon" }), fx.draw(1), fx.loseLife(1)),
        ],
        label: "Sacrifice another creature: trample (a Klingon: draw, lose 1 life)",
      }),
    ],
  },
  "Gray and Adira, Forever Joined": {
    abilities: [
      triggered(
        when.yourCombat,
        [fx.copyToken(ref.target(), { nonlegendary: true, addKeywords: ["haste"], sacrificeAtEndStep: true })],
        {
          targets: [target.creature("t", { controller: "you" })],
          condition: cond.amountAtLeast(amount.turnEvents({ event: "cast", who: "you", notTypes: ["Creature"] }), 1),
          label: "After a noncreature spell: a hasty token copy, sacrificed at the end step",
        },
      ),
    ],
  },
  "Hemmer, Fixing What Is Broken": {
    abilities: [
      staticAbility(
        { subtype: "Spacecraft", controller: "you" },
        { addKeywords: ["hexproof"] },
        { condition: cond.yourTurn, label: "During your turn, your Spacecraft have hexproof" },
      ),
      triggered(when.tapsSelf, fx.loot(), { label: "Becomes tapped: draw, then discard" }),
    ],
  },
  "Hit It!": {
    abilities: [
      staticAbility(CREATURE_YOU_CONTROL, { addKeywords: ["haste"] }, { label: "Your creatures have haste" }),
      triggered(
        when.entersSelf,
        [
          fx.lookAtTop(5, {
            filter: { types: ["Land"] },
            count: 1,
            exact: true,
            to: { to: "battlefield", tapped: true },
            rest: "graveyard",
            revealAll: true,
          }),
        ],
        { label: "A land among the top five, tapped; the rest into your graveyard" },
      ),
    ],
  },
  "The Inner Light": {
    abilities: [
      chapter([1], [fx.toBattlefield(ref.target())], {
        targets: [
          target.cardInGraveyard("t", { types: ["Creature"], colors: ["G", "W"] }, "you", "green or white creature card"),
        ],
      }),
      chapter(
        [2],
        [
          fx.whenThisTurn(when.combatDamageToPlayer, ref.target(), [fx.draw(amount.eventAmount)], {
            label: "Combat damage to a player: draw that many",
          }),
        ],
        { targets: [target.creature()] },
      ),
      chapter([3], [fx.gainLife(amount.maxPower(CREATURE_YOU_CONTROL)), fx.createTokens(TREASURE)]),
    ],
  },
  "Kirk, Commanding Officer": {
    abilities: [
      whenYouAttackWithPower8([fx.impulse(1)], { label: "Total power 8+: exile the top card, play it this turn" }),
      activated({
        mana: "{2}",
        sacrifice: true,
        targets: [target.permanent("t", ["Artifact", "Enchantment"], {}, "artifact or enchantment")],
        effects: [fx.destroy(ref.target())],
        label: "Sacrifice it: destroy an artifact or enchantment",
      }),
    ],
  },
  "Live Long and Prosper": {
    rules: { cantBeCountered: true },
    spell: spell(
      [],
      [fx.gainLife(amount.lifeTotal), fx.draw(amount.cardsIn("hand")), fx.untilYourNextTurn({ maxHandSize: "none" })],
    ),
  },
  "Locutus, the One Who Speaks": {
    abilities: [
      staticAbility(ARTIFACT_CREATURES_YOU, { power: 1, toughness: 1 }, { label: "Artifact creatures get +1/+1" }),
      activated({
        mana: "{W}{B}",
        discardSelf: true,
        fromHand: true,
        targets: [target.creature()],
        effects: [fx.damage(2, ref.target()), fx.gainLife(2)],
        label: "Discard: 2 damage to a creature, 2 life",
      }),
    ],
  },
  "Lore, Positronic Provocateur": {
    abilities: [
      triggeredModal(when.entersSelf, [
        mode("+1/+0 and can't be blocked", [target.creature()], [fx.pump(ref.target(), 1, 0, ["unblockable"])]),
        mode("Surveil 2", [], [fx.surveil(2)]),
      ]),
    ],
  },
  "L'Rell, Fierce Visionary": {
    abilities: [
      triggered(when.yourCombat, KLINGON_FOR_THE_TURN, { label: "A Klingon Warrior, sacrificed at the end step" }),
      activated({
        mana: "{2}",
        sacrificeOther: { filter: ARTIFACT_OR_CREATURE },
        effects: [fx.surveil(1)],
        label: "Sacrifice another creature or artifact: surveil 1",
      }),
    ],
  },
  "Mirror Universe Intrusion": {
    kicker: kicker("{4}{U}{B}"),
    spell: {
      modes: [
        {
          ...mode(
            "A token copy with menace",
            [target.creature("t", { controller: "opponent" })],
            [fx.copyToken(ref.target(), { addKeywords: ["menace"] })],
          ),
          condition: cond.not(cond.kicked),
        },
        {
          ...mode(
            "Kicked: a token copy with menace of each creature of an opponent",
            [target.player("p", "opponent")],
            [fx.copyToken(ref.permanentsOf(ref.target("p"), { types: ["Creature"] }), { addKeywords: ["menace"] })],
          ),
          condition: cond.kicked,
        },
      ],
    },
  },
  "Phlox, Unorthodox Doctor": {
    // Trample: read from the text.
    abilities: [
      triggered(when.combatDamage(WITH_COUNTER_YOU, true), [fx.draw(1)], {
        label: "A creature of yours with a counter deals combat damage to a player: draw",
      }),
    ],
  },
  "Sarek, Federation Ambassador": {
    abilities: [
      triggered(
        when.yourCombat,
        [
          fx.draw(amount.per(FEDERATION, 5), ref.you, "d"),
          ...fx.when(cond.amountAtLeast(amount.v("d"), 3), fx.addCountersAll(CREATURE_YOU_CONTROL, 2)),
        ],
        { label: "Federation: a card per five creature types (at three, two +1/+1 counters on your creatures)" },
      ),
    ],
  },
  "Seven of Nine": {
    abilities: [triggered(when.faceDilemma, [fx.draw(1)], { label: "Dilemma: draw a card" })],
  },
  "Spock, Always Your Friend": {
    abilities: [
      triggered(when.entersSelf, [fx.lookAtTop(4, { filter: { notTypes: ["Creature", "Land"] }, rest: "bottom" })], {
        label: "A noncreature, nonland card among the top four",
      }),
    ],
  },
  "The Traveler": {
    // Reach, vigilance: read from the text.
    cda: { power: STRANGE_NEW_WORLDS },
  },
  "Vash, Freelance Archaeologist": {
    abilities: [
      triggered(when.yourUpkeep, [fx.surveil(1)], { label: "Surveil 1" }),
      triggered(when.zoneChange(["graveyard"], { whose: "you" }), [fx.draw(1)], {
        oncePerTurn: true,
        label: "A card leaves your graveyard: draw (once each turn)",
      }),
    ],
  },
  "Worf, Honor-Bound Warrior": {
    abilities: [
      whenYouAttackWithPower8([fx.pump(ref.self, amount.powerOf(ref.self), 0)], { label: "Total power 8+: double its power" }),
      activated({
        tapOthers: { filter: ARTIFACT_OR_CREATURE, count: 2, includeSelf: true },
        sorcerySpeed: true,
        effects: [fx.addCounters(ref.self, 1)],
        label: "Tap two artifacts and/or creatures: +1/+1 counter",
      }),
    ],
  },
  "Year of Hell": {
    abilities: [chapter([1, 2, 3], [fx.draw(1, ref.eachPlayer), fx.damage(2, ref.eachPlayer)])],
  },
  "Zero, Incorporeal Sensate": {
    // Lifelink: read from the text.
    abilities: [
      triggered(
        when.entersSelf,
        [
          fx.discard(1, ref.target(), {
            chooser: "controller",
            filter: { notTypes: ["Land"] },
            exile: true,
            optional: true,
            store: "z",
          }),
          ...fx.when(cond.v("z"), fx.grantPlay(ref.stored("z"), { for: "owner", forever: true, extraCost: 2 })),
        ],
        {
          targets: [target.player("t", "opponent")],
          label: "Exiles a nonland card from an opponent's hand: its owner may play it for {2} more",
        },
      ),
    ],
  },
};
