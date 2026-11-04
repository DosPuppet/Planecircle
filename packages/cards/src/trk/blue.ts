/** Star Trek — blue cards (lot A). */
import {
  activated,
  amount,
  type CardScript,
  CREATURE_OR_SPACECRAFT,
  CREATURE_YOU_CONTROL,
  chapter,
  chooseTwo,
  cond,
  doesntUntap,
  entersWith,
  eventReplacement,
  FACED_DILEMMA,
  FEDERATION,
  fx,
  kicker,
  modal,
  mode,
  OFFICER,
  playerStatic,
  ROMULAN,
  ref,
  STRANGE_NEW_WORLDS,
  spell,
  staticAbility,
  target,
  targetObj,
  triggered,
  triggeredModal,
  when,
} from "./common";

const NONCREATURE_SPELL = { notTypes: ["Creature" as const] };
const ARTIFACT_OR_CREATURE = { types: ["Artifact" as const, "Creature" as const] };
/** The source isn't a creature (a Spacecraft below its last threshold). */
const NOT_A_CREATURE = cond.not(cond.sourceMatches({ types: ["Creature"] }));

/** "Tap [target] and put a stun counter on it." */
const tapAndStun = (r = ref.target()) => [fx.tap(r), fx.counters(r, "stun")];

export const BLUE: Record<string, CardScript> = {
  "Anthropological Mission": {
    abilities: [
      triggered(
        when.castSpell("you", NONCREATURE_SPELL),
        [fx.counters(ref.self, "quest", 1), fx.draw(1), ...fx.when(cond.not(cond.counterAtLeast("quest", 3)), fx.discard(1))],
        { label: "Noncreature spell: quest counter, draw, then discard below three counters" },
      ),
    ],
  },
  "The Caretaker": {
    // Vigilance and ward {2}: read from the text.
    abilities: [
      triggered(
        when.eachEndStep,
        [
          { op: "exileUntil", filter: { notTypes: ["Land"] }, store: "c", who: ref.target() },
          fx.castNow(ref.stored("c"), { free: true }),
        ],
        {
          targets: [target.player("t", "opponent")],
          condition: FACED_DILEMMA,
          label: "A dilemma this turn: cast the opponent's next nonland card for free",
        },
      ),
    ],
  },
  "Cetacean Ops": {
    // Ward {1}: read from the text.
    abilities: [
      triggered(when.castSpell("you", NONCREATURE_SPELL), [fx.addCounters(ref.self, 1)], {
        label: "Noncreature spell: +1/+1 counter",
      }),
    ],
  },
  "Cloak and Phaser": {
    costReduction: { generic: STRANGE_NEW_WORLDS },
    spell: spell([], [fx.createTokens(ROMULAN, 2), fx.draw(2), fx.discard(1)]),
  },
  "Cloistered Telepath": {
    abilities: [triggered(when.entersSelf, [fx.draw(1), fx.discard(1)], { label: "Draw, then discard" })],
  },
  "Consider the Prime Directive": {
    spell: modal(
      mode(
        "Interfere: counter a spell unless its controller pays {3}",
        [target.spell()],
        [fx.unlessPays(ref.controllerOf(ref.target()), { mana: "{3}" }, fx.counter(ref.target()))],
      ),
      mode(
        "Observe: tap and stun up to one creature, draw",
        [target.upTo(1, target.creature("o"))],
        [...tapAndStun(ref.target("o")), fx.draw(1)],
      ),
    ),
  },
  "Data, New Life": {
    abilities: [triggered(when.draw(), [fx.addCounters(ref.self, 1)], { label: "You draw: +1/+1 counter" })],
  },
  "Deep Space Scan": {
    spell: spell([], [fx.draw(STRANGE_NEW_WORLDS), fx.untilYourNextTurn({ maxHandSize: "none" })]),
  },
  "Emergency Holographic Crew": {
    abilities: [
      triggeredModal(when.entersSelf, [
        mode(
          "Return a Spacecraft card",
          [target.cardInGraveyard("t", { subtype: "Spacecraft" }, "you", "Spacecraft card")],
          [fx.toHand(ref.target())],
        ),
        mode("Surveil 2", [], [fx.surveil(2)]),
      ]),
    ],
  },
  Energize: {
    // Beam me up: read from the text.
    spell: spell([target.creature("t", { controller: "opponent" })], [fx.toHand(ref.target())]),
  },
  "Enterprise NX-01": {
    abilities: [
      triggered(when.entersSelf, tapAndStun(), {
        targets: [target.creature("t", { controller: "opponent" })],
        label: "Taps and stuns an opposing creature",
      }),
    ],
  },
  "Federation Probe": {
    abilities: [
      triggeredModal(when.entersSelf, [
        mode("+1/+1 until end of turn", [target.creature()], [fx.pump(ref.target(), 1, 1)]),
        mode("Surveil 1", [], [fx.surveil(1)]),
      ]),
    ],
  },
  "Guidance Failure": {
    costReduction: { generic: 1, condition: cond.targetMatches("t", { attacking: true }) },
    spell: spell([targetObj("t", CREATURE_OR_SPACECRAFT, "creature or Spacecraft")], [fx.topOrBottom(ref.target())]),
  },
  "Highly Illogical": {
    kicker: kicker("{1}{U}"),
    spell: modal(
      {
        ...mode(
          "Counter a spell with mana value 2 or less",
          [target.spell("t", { maxManaValue: 2 })],
          [fx.counter(ref.target())],
        ),
        condition: cond.not(cond.kicked),
      },
      { ...mode("Kicked: counter a spell", [target.spell("k")], [fx.counter(ref.target("k"))]), condition: cond.kicked },
    ),
  },
  "Hoshi Sato, Exolinguist": {
    abilities: [
      triggered(when.entersSelf, [fx.lookAtTop(FEDERATION, { count: 1, exact: true, rest: "bottom" })], {
        label: "Federation: one of the top X cards into your hand",
      }),
    ],
  },
  "Interstellar Effigy": {
    abilities: [
      triggered(when.entersSelf, [fx.toHand(ref.target())], {
        targets: [target.creature("t", { controller: "opponent" })],
        label: "Returns an opposing creature to hand",
      }),
    ],
  },
  "Jett Reno, Problem Solver": {
    abilities: [
      triggered(when.tapsSelf, fx.ifElse(cond.sourceMatches({ minPower: 4 }), [fx.draw(1)], [fx.surveil(1)]), {
        label: "Becomes tapped: surveil 1 (power 4+: draw instead)",
      }),
      triggered(when.faceDilemma, [fx.addCounters(ref.self, 1)], { label: "Dilemma: +1/+1 counter" }),
    ],
  },
  "Kobayashi Maru Scenario": {
    abilities: [
      triggeredModal(
        when.yourUpkeep,
        [
          mode(
            "Hail: return a creature with mana value 3 or less",
            [target.upTo(1, target.creature("t", { controller: "opponent", maxManaValue: 3 }))],
            [fx.toHand(ref.target())],
          ),
          mode("Sensors: draw two cards", [], [fx.draw(2)]),
          mode("Transport: two Officers", [], [fx.createTokens(OFFICER, 2)]),
          mode("Abandon Ship: you lose the game", [], [fx.playerLoses(ref.you)]),
        ],
        { uniqueModes: true, label: "Upkeep: a mode not chosen before" },
      ),
    ],
  },
  "Lieutenant Commander Data": {
    abilities: [
      triggered(when.castSpell("any", NONCREATURE_SPELL), [fx.addCounters(ref.self, 1)], {
        label: "A noncreature spell: +1/+1 counter",
      }),
      activated({
        mana: "{1}",
        removeCounterFrom: { filter: CREATURE_YOU_CONTROL, kind: "any", n: 3 },
        effects: [fx.draw(1)],
        label: "Remove three counters from your creatures: draw",
      }),
    ],
  },
  "Lt. Cmdr. Geordi La Forge": {
    abilities: [
      eventReplacement({
        event: "counters",
        to: "yourSide",
        toFilter: { types: ["Artifact"] },
        counter: "charge",
        modify: { times: 2 },
        label: "Twice as many charge counters on your artifacts",
      }),
    ],
  },
  "Make It So": {
    spell: modal(
      mode(
        "Untap a permanent of yours, a player draws two",
        [target.permanent("u", [], { controller: "you" }, "permanent you control"), target.player("p")],
        [fx.untap(ref.target("u")), fx.draw(2, ref.target("p"))],
      ),
      mode("An Officer and draw two", [], [fx.createTokens(OFFICER), fx.draw(2)]),
    ),
  },
  Marooned: {
    enchant: { filter: { types: ["Artifact", "Creature"] }, label: "artifact or creature" },
    abilities: [
      triggered(when.entersSelf, fx.mayPay("{3}", "tap the enchanted permanent", fx.tap(ref.attached)), {
        label: "May pay {3}: tap the enchanted permanent",
      }),
      staticAbility("attached", { addKeywords: ["cantBeBeamedUp"] }, { label: "Can't be beamed up" }),
      doesntUntap("attached"),
    ],
  },
  "Melkotian Adjudicator": {
    abilities: [triggered(when.faceDilemma, [fx.addCounters(ref.self, 1)], { label: "Dilemma: +1/+1 counter" })],
  },
  "Mr. Spock, Science Officer": {
    abilities: [eventReplacement({ event: "draw", to: "you", modify: { times: 2 }, label: "Draws two cards instead of one" })],
  },
  "Nyota Uhura, Communications": {
    asEnters: [fx.chooseForSelf("number", { options: Array.from({ length: 11 }, (_, i) => String(i)) })],
    abilities: [
      triggered(when.castSpell("opponent", { chosen: "number" }), [fx.draw(1)], {
        label: "Open a Channel: an opponent's spell of the chosen number, draw",
      }),
    ],
  },
  "Open Communications": {
    // Beam me up: read from the text.
    spell: spell([], [fx.draw(1)]),
  },
  "Romulan Bird-of-Prey": {
    abilities: [
      staticAbility("self", { addKeywords: ["hexproof"] }, { condition: NOT_A_CREATURE, label: "Cloaking Device: hexproof" }),
      triggered(when.castSpell("you", NONCREATURE_SPELL), [fx.counters(ref.self, "charge", 2)], {
        condition: NOT_A_CREATURE,
        label: "Noncreature spell: two charge counters",
      }),
    ],
  },
  "Rules of Acquisition": {
    spell: modal(
      mode(
        "Follow the 3rd Rule: gain control of a permanent, its controller draws three",
        [target.nonland("t", { controller: "opponent" }, "nonland permanent an opponent controls")],
        [fx.draw(3, ref.controllerOf(ref.target())), fx.gainControl(ref.target(), { indefinitely: true })],
      ),
      mode(
        "Follow the 98th Rule: an opponent gains control of a permanent of yours, you draw three",
        [target.player("p", "opponent"), target.nonland("g", { controller: "you" }, "nonland permanent you control")],
        [
          fx.giveControl(ref.target("g"), ref.target("p")),
          ...fx.when(cond.targetMatches("g", { controller: "opponent" }), fx.draw(3)),
        ],
      ),
    ),
  },
  "Seven of Nine, Unassimilated": {
    abilities: [
      triggered(
        { on: "step", step: "main", whose: "you", nth: 1 },
        [fx.draw(1), ...fx.when(cond.not(cond.amountAtLeast(STRANGE_NEW_WORLDS, 5)), fx.discard(1))],
        { label: "First main phase: draw, then discard below five differently named lands" },
      ),
      activated({
        mana: "{6}{U}",
        activationCondition: cond.amountAtLeast(STRANGE_NEW_WORLDS, 7),
        effects: [fx.modify(ref.self, {}, "permanent", [7, 9])],
        label: "Base power and toughness 7/9",
      }),
    ],
  },
  "Starfleet Spanner Jockey": {
    // Defender: read from the text.
    abilities: [
      staticAbility(
        "self",
        { addKeywords: ["attacksDespiteDefender"] },
        {
          condition: cond.amountAtLeast(amount.turnEvents({ event: "cast", who: "you", notTypes: ["Creature"] }), 1),
          label: "Attacks despite defender after a noncreature spell",
        },
      ),
    ],
  },
  "Subcommander T'Pol": {
    abilities: [
      triggeredModal(when.entersSelf, [
        mode(
          "Counter an activated or triggered ability",
          [{ id: "a", label: "activated or triggered ability", filter: { stackItems: { only: "abilities" } } }],
          [fx.counter(ref.target("a"))],
        ),
        mode(
          "Tap up to one artifact or creature, stun counter",
          [target.upTo(1, targetObj("t", ARTIFACT_OR_CREATURE, "artifact or creature"))],
          tapAndStun(),
        ),
      ]),
    ],
  },
  "Suurok-Class Science Vessel": {
    abilities: [triggered(when.entersSelf, [fx.draw(1)], { label: "Draw a card" })],
  },
  "Suus Mahna Practitioner": {
    abilities: [
      activated({
        mana: "{4}{U}",
        tap: true,
        reduction: { generic: STRANGE_NEW_WORLDS },
        targets: [target.creature()],
        effects: [fx.tap(ref.target())],
        label: "Strange new worlds: tap a creature",
      }),
    ],
  },
  "Test of Priorities": {
    spell: modal(
      mode("Power to Engines: surveil 2, then draw", [], [fx.surveil(2), fx.draw(1)]),
      mode(
        "Power to Life Support: exile a creature of yours, it returns at the end step",
        [target.creature("t", { controller: "you" })],
        [fx.exileCard(ref.target(), { name: "k" }), fx.delayed([fx.toBattlefield(ref.target("k"))], { k: ref.stored("k") })],
      ),
    ),
  },
  "Those Old Scientists": {
    abilities: [
      chapter([1], [fx.draw(2), fx.discard(2)]),
      chapter([2], [fx.toHand(ref.target())], {
        targets: [
          target.upTo(
            1,
            target.cardInGraveyard(
              "t",
              { types: ["Artifact", "Instant", "Sorcery"] },
              "you",
              "artifact, instant or sorcery card",
            ),
          ),
        ],
      }),
      chapter([3], [fx.moveTo(ref.target(), { to: "libraryTop", shuffle: true })], {
        targets: [target.upTo(2, target.cardInGraveyard("t", {}, "any", "card in a graveyard"))],
      }),
    ],
  },
  "V'Ger, the Intruder": {
    abilities: [when.entersSelf, when.attacksSelf].map((trigger) =>
      triggeredModal(trigger, [
        mode(
          "Look at an opponent's hand, then draw",
          [target.player("p", "opponent")],
          [fx.look(ref.handOf(ref.target("p"))), fx.draw(1)],
        ),
        mode(
          "Opposing creatures get -1/-0 until your next turn",
          [],
          [fx.modifyAll({ types: ["Creature"], controller: "opponent" }, { power: -1 }, "untilYourNextTurn")],
        ),
      ]),
    ),
  },
  "Wesley Crusher, Starfleet Cadet": {
    abilities: [
      triggeredModal(
        when.entersSelf,
        chooseTwo(
          {
            label: "Counter a noncreature spell unless {2}",
            targets: [target.spell("s", { notTypes: ["Creature"] })],
            effects: [fx.unlessPays(ref.controllerOf(ref.target("s")), { mana: "{2}" }, fx.counter(ref.target("s")))],
          },
          {
            label: "Return a creature with mana value 2 or less",
            targets: [target.creature("b", { maxManaValue: 2 })],
            effects: [fx.toHand(ref.target("b"))],
          },
          {
            label: "A creature can't be blocked",
            targets: [target.creature("u")],
            effects: [fx.pump(ref.target("u"), 0, 0, ["unblockable"])],
          },
          {
            label: "A player draws two, then discards two",
            targets: [target.player("p")],
            effects: [fx.draw(2, ref.target("p")), fx.discard(2, ref.target("p"))],
          },
        ),
      ),
    ],
  },
  "Zefram Cochrane, Warp Pioneer": {
    abilities: [
      playerStatic({ lookAt: "libraryTop", label: "You may look at the top card of your library" }),
      playerStatic({
        playFrom: { zone: "libraryTop", filter: { types: ["Artifact"] }, what: "spells", oncePerTurn: true },
        label: "Once each turn, an artifact spell from the top of your library",
      }),
      entersWith({
        affects: { subtype: "Spacecraft", controller: "you" },
        counters: 2,
        counterKind: "charge",
        label: "Your Spacecraft enter with two more charge counters",
      }),
    ],
  },
};
