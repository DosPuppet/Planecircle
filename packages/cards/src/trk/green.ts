/** Star Trek — green cards (lot A). */
import {
  ARTIFACT_CREATURE,
  activated,
  amount,
  BASIC_OR_PLANET,
  block,
  blockAbility,
  type CardScript,
  CREATURE_YOU_CONTROL,
  chapter,
  cond,
  eventReplacement,
  FEDERATION,
  FOOD,
  fx,
  ILLUSION_3,
  investigate,
  MURF,
  manaAbility,
  modal,
  mode,
  newPlanet,
  OFFICER,
  PORTHOS,
  playerStatic,
  protectionAbility,
  ref,
  STRANGE_NEW_WORLDS,
  spell,
  staticAbility,
  TREASURE,
  target,
  targetObj,
  triggered,
  triggeredModal,
  when,
} from "./common";

/** "The second time this ability has resolved this turn" (`countResolution`). */
const SECOND_TIME = cond.all(cond.v("n", 2), cond.not(cond.v("n", 3)));
const WITH_COUNTER_YOU = { types: ["Creature" as const], controller: "you" as const, withCounter: "any" };

export const GREEN: Record<string, CardScript> = {
  "Adversary by Algorithm": {
    // Beam me up: read from the text.
    spell: spell([], [fx.createTokens(ILLUSION_3)]),
  },
  "Amok Time": {
    abilities: [
      chapter([1], [fx.fight(ref.target("a"), ref.target("b"))], {
        targets: [target.creature("a", { controller: "you" }), target.upTo(1, target.creature("b", { controller: "opponent" }))],
      }),
      chapter([2], [fx.gainLife(3)]),
      chapter([3], [fx.toHand(ref.target())], {
        targets: [target.cardInGraveyard("t", { types: ["Creature"] }, "you", "creature card")],
      }),
    ],
  },
  "Astute Terraformer": {
    abilities: [
      activated({
        mana: "{6}",
        reduction: { generic: STRANGE_NEW_WORLDS },
        oncePerTurn: true,
        effects: [fx.pump(ref.self, 2, 2)],
        label: "Strange new worlds: +2/+2",
      }),
    ],
  },
  "Branching Timeline": {
    spell: spell(
      [],
      [
        fx.lookAtTop(STRANGE_NEW_WORLDS, {
          filter: { permanent: true },
          count: 99,
          exact: true,
          to: { to: "battlefield", tapped: true },
          rest: "bottom",
          revealAll: true,
        }),
      ],
    ),
  },
  "Captain Jonathan Archer": {
    abilities: [
      triggered(when.entersSelf, [fx.createTokens(PORTHOS)], { label: "Porthos, a legendary 1/1 Dog" }),
      activated({
        mana: "{G}",
        tap: true,
        sorcerySpeed: true,
        targets: [target.creature("t", { controller: "you" })],
        effects: [fx.pump(ref.target(), FEDERATION, FEDERATION)],
        label: "Federation: a creature of yours gets +X/+X",
      }),
    ],
  },
  "Captain Kathryn Janeway": {
    abilities: [
      playerStatic({ extraLands: 1, label: "An additional land on each of your turns" }),
      triggered(when.enters(CREATURE_YOU_CONTROL), [fx.explore(ref.eventObject)], {
        label: "A creature of yours enters: it explores",
      }),
    ],
  },
  "Captain Pike, Fullness of Time": {
    cda: { pt: STRANGE_NEW_WORLDS },
    abilities: [
      playerStatic({ lookAt: "libraryTop", label: "You may look at the top card of your library" }),
      playerStatic({ playFrom: { zone: "libraryTop", what: "lands" }, label: "You may play lands from the top of your library" }),
    ],
  },
  "Cold-Blooded Crew": {
    // Basic landcycling: read from the text.
    abilities: [
      triggered(when.entersSelf, [fx.addCounters(ref.target(), 2)], {
        targets: [target.creature()],
        label: "Two +1/+1 counters",
      }),
      blockAbility(block.notByPowerLE2),
    ],
  },
  "Common Goal": {
    spell: spell(
      [target.between(1, 2, target.creature("a", { controller: "you" })), target.creature("b", { controller: "opponent" })],
      [fx.eachOfDealsDamage(ref.target("a"), ref.target("b"))],
    ),
  },
  "Culber and Stamets, Star-Crossed": {
    abilities: [
      triggeredModal(when.entersSelf, [
        mode("+1/+1 counter", [target.creature()], [fx.addCounters(ref.target(), 1)]),
        mode("Two mana of any one color", [], [fx.addManaChoice(2)]),
      ]),
    ],
  },
  "Dathon and Picard at El-Adrel": {
    spell: modal(
      mode("Temba, His Arms Wide: +3/+3 and trample", [target.creature()], [fx.pump(ref.target(), 3, 3, ["trample"])]),
      mode(
        "Shaka, When the Walls Fell: each opponent sacrifices a nontoken artifact or enchantment",
        [],
        [fx.sacrifice(ref.eachOpponent, { types: ["Artifact", "Enchantment"], token: false })],
      ),
    ),
  },
  "David and Carol Marcus, Creators": {
    abilities: [triggered(when.entersSelf, [newPlanet()], { label: "A tapped New Planet" })],
  },
  "Dominion Assault Force": {
    // Vigilance: read from the text.
    abilities: [
      triggeredModal(when.entersSelf, [
        mode(
          "Exile a card from a graveyard",
          [target.cardInGraveyard("t", {}, "any", "card in a graveyard")],
          [fx.exile(ref.target())],
        ),
        mode("Surveil 1", [], [fx.surveil(1)]),
      ]),
    ],
  },
  "Dominion Supervisor": {
    abilities: [
      triggered(when.entersSelf, [fx.addCounters(ref.target(), 1)], { targets: [target.creature()], label: "+1/+1 counter" }),
      staticAbility(WITH_COUNTER_YOU, { addKeywords: ["trample"] }, { label: "Your creatures with counters have trample" }),
    ],
  },
  "Dr. Joseph M'Benga": {
    abilities: [
      staticAbility(
        { ...WITH_COUNTER_YOU, other: true },
        { addKeywords: ["hexproof"] },
        { label: "Your other creatures with counters have hexproof" },
      ),
      eventReplacement({
        event: "counters",
        to: "yourSide",
        toFilter: { types: ["Creature"] },
        modify: { times: 2 },
        label: "Twice as many counters on your creatures",
      }),
    ],
  },
  'Dr. Leonard "Bones" McCoy': {
    // Flash: read from the text.
    abilities: [
      triggeredModal(when.entersSelf, [
        mode(
          "Return a non-Doctor permanent card",
          [target.cardInGraveyard("t", { permanent: true, notSubtype: "Doctor" }, "you", "non-Doctor permanent card")],
          [fx.toHand(ref.target())],
        ),
        mode(
          "Up to one other creature returns when it dies this turn",
          [target.upTo(1, target.creature("c", { other: true }))],
          [
            fx.whenThisTurn(when.diesSelf, ref.target("c"), [
              fx.delayed([fx.toBattlefield(ref.target("d"), { counters: { kind: "+1/+1", n: 1 } })], { d: ref.eventObject }),
            ]),
          ],
        ),
      ]),
    ],
  },
  "Final Frontier": {
    // Beam me up: read from the text.
    spell: spell([], [fx.search(BASIC_OR_PLANET, { to: "battlefield", tapped: true })]),
  },
  "Genesis Device": {
    abilities: [
      triggered(when.entersSelf, [fx.search(BASIC_OR_PLANET, { to: "battlefield", tapped: true })], {
        label: "A basic land or Planet, tapped",
      }),
      activated({
        mana: "{3}{G}{G}",
        tap: true,
        sacrifice: true,
        sorcerySpeed: true,
        effects: [
          fx.chooseAmong(ref.permanentsOf(ref.you, { types: ["Land"] }), ref.you, "s", {
            anyNumber: true,
            prompt: "Lands to sacrifice",
          }),
          fx.sacrificeIt(ref.stored("s")),
          fx.search({ types: ["Land"] }, { to: "battlefield", tapped: true }, amount.refCount(ref.stored("s"))),
        ],
        label: "Sacrifice any number of lands: that many lands from your library",
      }),
    ],
  },
  "Holo-Engineer": {
    abilities: [
      triggered(when.entersSelf, [fx.createTokens(ILLUSION_3)], { label: "A 3/3 Illusion" }),
      eventReplacement({
        event: "tokens",
        to: "you",
        instead: { token: ILLUSION_3 },
        modify: {},
        label: "Your tokens are 3/3 Illusions instead",
      }),
    ],
  },
  "Hologram Stalker": {
    abilities: [
      triggered(when.entersSelf, [fx.toHand(ref.target())], {
        targets: [target.cardInGraveyard("t", { permanent: true }, "you", "permanent card")],
        label: "Returns a permanent card to your hand",
      }),
      triggered(when.zoneChange(["graveyard"], { whose: "you" }), [fx.createTokens(ILLUSION_3)], {
        oncePerTurn: true,
        label: "A card leaves your graveyard: a 3/3 Illusion (once each turn)",
      }),
    ],
  },
  "I'm a Doctor, Not a . . .": {
    spell: spell(
      [target.creature("t", { controller: "you" })],
      [
        fx.addCounters(ref.target(), 1),
        fx.untap(ref.target()),
        fx.modify(ref.target(), { power: 1, toughness: 1, setSubtypes: ["Doctor"] }),
      ],
    ),
  },
  "Jadzia Dax, Living Legacy": {
    abilities: [
      triggered(
        { on: "step", step: "main", whose: "you", nth: 1 },
        [fx.addCounters(ref.self, 1), fx.addManaTimes(amount.countersAmong({ self: true }, "any"), "G")],
        { label: "First main phase: +1/+1 counter, {G} per counter" },
      ),
      activated({
        mana: "{2}{G}",
        discardSelf: true,
        fromHand: true,
        targets: [target.creature()],
        effects: [fx.addCounters(ref.target(), 2)],
        label: "Transfer Symbiont: two +1/+1 counters",
      }),
    ],
  },
  "Jake Sisko, War Correspondent": {
    abilities: [
      triggered(when.landfall, [fx.gainLife(1), fx.countResolution("n"), ...fx.when(SECOND_TIME, investigate())], {
        label: "Landfall: 1 life (investigate the second time)",
      }),
    ],
  },
  "MACO Strike Team": {
    abilities: [
      triggered(when.targetedByOpponent(CREATURE_YOU_CONTROL), [fx.createTappedTokens(OFFICER, 1)], {
        label: "A creature of yours targeted by an opponent: a tapped Officer",
      }),
    ],
  },
  Moopsy: {
    // Deathtouch: read from the text.
    abilities: [activated({ mana: "{2}", effects: [fx.pump(ref.self, 0, 0, ["reach"])], label: "Reach" })],
  },
  "Neelix, Moral Support": {
    abilities: [
      triggered(when.entersSelf, [fx.createTokens(FOOD)], { label: "A Food" }),
      triggered(when.gainLife, [fx.addCounters(ref.self, 1)], { label: "You gain life: +1/+1 counter" }),
    ],
  },
  "Photosynthetic Physician": {
    // Reach: read from the text.
    abilities: [
      activated({
        mana: "{G}",
        exileSelf: true,
        fromGraveyard: true,
        sorcerySpeed: true,
        effects: [fx.createTokens(OFFICER)],
        label: "Exile it from your graveyard: an Officer",
      }),
    ],
  },
  "Rok-Tahk, Budding Scientist": {
    abilities: [
      staticAbility(CREATURE_YOU_CONTROL, { addAbilities: [manaAbility("G", 2)] }, { label: "Your creatures: {T}: Add {G}{G}" }),
      triggered(when.entersSelf, [fx.createTokens(MURF)], { label: "Murf, a legendary 0/1 Ooze Slug" }),
    ],
  },
  "Saru, Unthreatened": {
    // Flash: read from the text.
    abilities: [
      triggered(when.entersSelf, [fx.pump(ref.target(), 0, 0, ["hexproof"])], {
        targets: [target.creature("t", { controller: "you", other: true })],
        label: "Another creature of yours gains hexproof",
      }),
    ],
  },
  "Saurian Explorer": {
    abilities: [
      triggered(when.landfall, [fx.pump(ref.self, 2, 2)], { label: "Landfall: +2/+2" }),
      activated({ mana: "{6}", sorcerySpeed: true, effects: [newPlanet()], label: "A tapped New Planet" }),
    ],
  },
  "Species 8472": {
    abilities: [
      triggered(when.entersSelf, [fx.gainLife(STRANGE_NEW_WORLDS)], { label: "Strange new worlds: gain X life" }),
      blockAbility(block.notBy(ARTIFACT_CREATURE, "Can't be blocked by artifact creatures")),
      protectionAbility({
        from: { types: ["Artifact"], controller: "opponent" },
        hexproofOnly: true,
        label: "Can't be the target of abilities from artifact sources your opponents control",
      }),
    ],
  },
  "Stable Wormhole": {
    abilities: [triggered(when.attackWith(1), [newPlanet()], { label: "You attack: a tapped New Planet" })],
  },
  "Support Mission": {
    abilities: [
      triggered(
        when.enters(CREATURE_YOU_CONTROL),
        [
          fx.counters(ref.self, "quest", 1),
          ...fx.ifElse(
            cond.counterAtLeast("quest", 5),
            [fx.addCounters(ref.eventObject, 2)],
            [fx.addCounters(ref.eventObject, 1)],
          ),
        ],
        { label: "A creature of yours enters: quest counter, +1/+1 counter (two at five)" },
      ),
    ],
  },
  "Syndicate Liquidators": {
    // Trample: read from the text.
    abilities: [
      triggered(when.landfall, [fx.addCounters(ref.target(), 2)], {
        targets: [target.creature("t", { controller: "you" })],
        label: "Landfall: two +1/+1 counters",
      }),
    ],
  },
  "Temporal Conqueror": {
    abilities: [
      triggered(
        when.entersSelf,
        [
          fx.mill(3),
          fx.pickFromZone("graveyard", { types: ["Land"] }, { to: "hand" }, { store: "l", prompt: "A land card" }),
          ...fx.when(cond.not(cond.v("l")), fx.createTokens(TREASURE)),
        ],
        { label: "Mill 3, a land card to your hand (otherwise a Treasure)" },
      ),
    ],
  },
  "Test of Courage": {
    spell: modal(
      mode(
        "Alter the Past: exile a card from a graveyard, 2 life",
        [target.cardInGraveyard("t", {}, "any", "card in a graveyard")],
        [fx.exile(ref.target()), fx.gainLife(2)],
      ),
      mode(
        "Obliterate the Transwarp Network: destroy an artifact or enchantment with mana value 3 or less",
        [
          targetObj(
            "a",
            { types: ["Artifact", "Enchantment"], maxManaValue: 3 },
            "artifact or enchantment with mana value 3 or less",
          ),
        ],
        [fx.destroy(ref.target("a"))],
      ),
    ),
  },
  "U.S.S. Discovery, at Black Alert": {
    abilities: [when.entersSelf, when.attacksSelf].map((trigger) =>
      triggered(trigger, [fx.discover(5)], { label: "Discover 5" }),
    ),
  },
  "U.S.S. Voyager, Lone Wanderer": {
    abilities: [
      triggered(when.entersSelf, [fx.revealUntilN({ types: ["Land"] }, 2, { to: "battlefield", tapped: true })], {
        label: "Two land cards from your library, tapped",
      }),
    ],
  },
  "Warp Speed": {
    abilities: [
      playerStatic({ landsEnterUntapped: true, label: "Your lands enter untapped" }),
      triggered(
        when.entersSelf,
        [fx.search(BASIC_OR_PLANET, { to: "hand" }, 1, undefined, undefined, undefined, { reveal: true })],
        {
          label: "A basic land or Planet card",
        },
      ),
      activated({
        mana: "{7}{U}{U}",
        sacrifice: true,
        reduction: { generic: STRANGE_NEW_WORLDS },
        effects: [fx.draw(2)],
        label: "Strange new worlds: sacrifice it, draw two",
      }),
    ],
  },
  "Xindi Surveyors": {
    abilities: [triggered(when.landfall, [fx.addCounters(ref.self, 1)], { label: "Landfall: +1/+1 counter" })],
  },
};
