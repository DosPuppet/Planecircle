/** Star Trek — unique cards (lot C). */
import { type CardType, msg } from "@mtgx/engine";
import {
  activated,
  amount,
  type CardScript,
  CREATURE_YOU_CONTROL,
  chapter,
  cond,
  creature,
  doesntUntap,
  entersWith,
  eventReplacement,
  fx,
  INSTANT_SORCERY,
  manaAbility,
  NEUROFLUX_HEIRLOOM,
  OTHER_CREATURE_YOU_CONTROL,
  playerStatic,
  ref,
  STRANGE_NEW_WORLDS,
  spell,
  staticAbility,
  target,
  triggered,
  when,
} from "./common";

/** "Only creatures matching nothing can attack": the player can't attack this turn (Peace in Our Time). */
const NO_ATTACKER = { types: ["Creature" as const], notTypes: ["Creature" as const] };

/** The City on the Edge of Forever: 0/1 white Human with "Permanents can't phase in." */
const EDITH_HUMAN = creature("Human", ["W"], ["Human"], 0, 1, {
  abilities: [playerStatic({ noPhasingIn: true, affects: "each", label: "Permanents can't phase in" })],
  text: "Permanents can't phase in.",
});

const CARD_TYPES: CardType[] = ["Artifact", "Battle", "Creature", "Enchantment", "Instant", "Land", "Planeswalker", "Sorcery"];
/** All Good Things...: "all cards exiled with this Saga share a card type" (each one has a type the others have). */
const LINKED_SHARE_A_TYPE = cond.all(
  cond.amountAtLeast(amount.refCount(ref.linked), 1),
  cond.any(
    ...CARD_TYPES.map((t) =>
      cond.not(cond.amountGreater(amount.refCount(ref.linked), amount.refCount(ref.filtered(ref.linked, { types: [t] })))),
    ),
  ),
);

export const UNIQUE: Record<string, CardScript> = {
  "The Holodeck": {
    // "From outside the game": not done (docs/approximations.md).
    abilities: [
      playerStatic({
        playFrom: { zone: "graveyard", filter: { permanent: true, owner: "you" }, oncePerTurn: true, during: "yourTurn" },
        label: "Once during each of your turns, a permanent card from your graveyard",
      }),
    ],
  },
  "Q, Stacking the Deck": {
    // The ability the exiled card gains: an emblem linked to that card (docs/approximations.md).
    abilities: [
      triggered(
        when.entersSelf,
        [
          fx.shuffle(ref.you),
          fx.exileUntil({ notTypes: ["Land"] }, "q"),
          fx.emblem(
            "Q",
            msg(
              "Exile a card from your hand: Create a copy of the card exiled with Q. You may cast the copy. Activate only during your turn and only if that card is exiled.",
            ),
            [
              activated({
                activationCondition: cond.all(
                  cond.yourTurn,
                  cond.amountAtLeast(amount.cardsIn("hand"), 1),
                  cond.amountAtLeast(amount.refCount(ref.linked), 1),
                ),
                effects: [fx.exileFromOwnHand(ref.you, "x"), fx.castCopiesFree([ref.linked], 999, { paid: true })],
                label: "Exile a card from your hand: cast a copy of the exiled card",
              }),
            ],
            false,
            false,
            "em",
          ),
          fx.link(ref.stored("q"), ref.stored("em")),
        ],
        { label: "Exiles the next nonland card, which gains a copy ability" },
      ),
    ],
  },
  "Scotty, Miracle Worker": {
    abilities: [
      playerStatic({
        playFrom: {
          zone: "graveyard",
          filter: INSTANT_SORCERY,
          what: "spells",
          flashback: true,
          extra: {
            bounce: {
              filter: {
                types: ["Creature"],
                controller: "you",
                not: { anyOf: [{ keyword: "cantBeBeamedUp" }, { name: "Scotty, Miracle Worker" }] },
              },
              count: 1,
            },
          },
        },
        condition: cond.all(cond.yourTurn, cond.any(cond.step("main1"), cond.step("main2"))),
        label: "During your main phase, your instants and sorceries in your graveyard have beam me up",
      }),
    ],
  },
  "Vulcan Mind-Meld": {
    spell: spell(
      [target.player("p", "opponent")],
      [
        // The opponent exiles your top card face down (they look at it) and may play it; you exile their top two.
        fx.moveTo(ref.libraryTop(ref.you), { to: "exile", faceDown: "you", controller: ref.target("p") }, { name: "a" }),
        fx.grantPlay(ref.stored("a"), { forever: true, anyMana: true, for: "nonOwners" }),
        fx.moveTo(ref.libraryTopCards(ref.target("p"), 2), { to: "exile", faceDown: "you" }, { name: "b" }),
        fx.grantPlay(ref.stored("b"), { forever: true, anyMana: true }),
      ],
    ),
  },
  "The City on the Edge of Forever": {
    abilities: [
      chapter(
        [1],
        [fx.phaseOut(ref.zone("battlefield", ref.eachPlayer, { types: ["Artifact", "Creature"] })), fx.createTokens(EDITH_HUMAN)],
      ),
      chapter([2], [fx.draw(2), fx.loseLife(2, ref.eachPlayer)]),
      chapter(
        [3],
        [fx.sacrifice(ref.you, { types: ["Creature"], token: true }, 1, { store: "s" }), ...fx.when(cond.v("s"), fx.gainLife(5))],
      ),
    ],
  },
  "Dominion Saboteur": {
    asEnters: [
      fx.chooseCopy(
        { types: ["Artifact", "Creature"] },
        { anyController: true, optional: true, except: { removeSupertypes: ["Legendary"] }, copyCounters: true },
      ),
    ],
  },
  "Dr. McCoy, Surly Surgeon": {
    abilities: [
      triggered(when.entersSelf, [fx.addCounters(ref.target(), 1)], {
        targets: [target.creature("t", { controller: "you", other: true })],
        label: "+1/+1 counter on another creature of yours",
      }),
      eventReplacement({
        event: "destroy",
        to: "yourSide",
        toFilter: { types: ["Creature"], other: true, withCounter: "+1/+1" },
        instead: { removeCountersAndHeal: "+1/+1" },
        modify: {},
        label: "Destroyed: its +1/+1 counters removed and its damage healed instead",
      }),
    ],
  },
  "First Contact": {
    spell: spell(
      [],
      [
        fx.mill(4, ref.you, { name: "m" }),
        fx.pickFromZone(
          "graveyard",
          { permanent: true },
          { to: "hand" },
          { min: 0, pool: ref.stored("m"), prompt: "A permanent card" },
        ),
        ...fx.when(cond.not(cond.amountAtLeast(amount.gameStat("spellsCast"), 2)), fx.gainLife(2)),
      ],
    ),
  },
  "H.M.S. Bounty, Unlikely Timeship": {
    abilities: [
      triggered(
        when.entersSelf,
        fx.may(
          "search for a Whale card",
          fx.search({ subtype: "Whale" }, { to: "hand" }, 1, undefined, undefined, undefined, { reveal: true }),
        ),
        { label: "May search for a Whale card" },
      ),
    ],
    stationAbilities: {
      8: [
        triggered(
          when.combatDamageToPlayer,
          [
            fx.draw(1),
            ...fx.when(
              cond.all(cond.controls({ subtype: "Whale" }), cond.not(cond.amountAtLeast(amount.gameStat("extraTurnsBegun"), 1))),
              fx.extraTurn,
            ),
          ],
          { label: "Combat damage to a player: draw (an extra turn with a Whale, once a game)" },
        ),
      ],
    },
  },
  "Khan, Vengeful Heart": {
    castOptions: [{ kind: "exile" }],
    abilities: [
      triggered(
        when.entersSelf,
        [
          fx.sacrifice(ref.you, { types: ["Artifact", "Creature"], other: true }, 1, { optional: true, store: "s" }),
          ...fx.when(cond.v("s"), fx.draw(2)),
        ],
        { label: "May sacrifice another creature or artifact: draw two" },
      ),
    ],
  },
  "Kira Nerys, Firebrand": {
    // Trample: read from the text.
    abilities: [
      entersWith({
        affects: CREATURE_YOU_CONTROL,
        attacking: true,
        condition: cond.controls({ types: ["Creature"], attacking: true }),
        label: "While you attack, your creatures enter tapped and attacking",
      }),
      triggered(when.enters(OTHER_CREATURE_YOU_CONTROL), [fx.pump(ref.eventObject, 1, 1)], {
        label: "Another creature of yours enters: +1/+1",
      }),
    ],
  },
  "Peace in Our Time": {
    abilities: [
      triggered(
        { on: "step", step: "beginCombat", whose: "any" },
        [
          ...fx.mayForStore(ref.eventPlayer, "draw a card (and not attack this turn)", "d", fx.draw(1, ref.eventPlayer)),
          ...fx.when(
            cond.v("d"),
            fx.thisTurn({ attackersOnly: NO_ATTACKER }, ref.eventPlayer),
            fx.counters(ref.self, "peace", 1),
          ),
        ],
        { label: "Each combat: that player may draw a card and not attack, a peace counter" },
      ),
      triggered(when.yourUpkeep, [fx.winGame], {
        condition: cond.counterAtLeast("peace", 12),
        label: "Twelve peace counters: you win the game",
      }),
    ],
  },
  "All Good Things...": {
    abilities: [
      chapter([1, 2, 3], [fx.draw(2), fx.exileFromHandLinked(ref.you, {})]),
      chapter([4], [...fx.when(LINKED_SHARE_A_TYPE, fx.gainLife(10))]),
    ],
  },
  "Brazen Bluff": {
    // "That player may exile it": the spell is exiled like a counterspell that exiles (docs/approximations.md).
    spell: spell(
      [target.spell("t", { notTypes: ["Creature"], controller: "opponent" }, "noncreature spell an opponent controls")],
      [
        ...fx.mayForStore(ref.controllerOf(ref.target()), "exile your spell", "e", fx.counterExile(ref.target())),
        ...fx.when(cond.not(cond.v("e")), fx.castNow(ref.handOf(ref.you, { notTypes: ["Creature"] }), { free: true })),
      ],
    ),
  },
  "Dathon, His Heart Open": {
    abilities: [
      triggered(
        when.castSpell("you", { types: ["Enchantment"] }),
        [fx.draw(1), ...fx.when(cond.eventObjectMatches({ subtype: "Saga" }), fx.damage(2, ref.eachOpponent))],
        { label: "Enchantment spell: draw (a Saga: 2 damage to each opponent)" },
      ),
      activated({
        mana: "{2}",
        sorcerySpeed: true,
        targets: [target.permanent("t", ["Enchantment"], { controller: "you" }, "enchantment you control")],
        // "Choose a counter, put another of that kind": a counter of each kind it has (docs/approximations.md).
        effects: [fx.proliferate(1, ref.target())],
        label: "Another counter of a kind on an enchantment of yours",
      }),
    ],
  },
  "Dr. Beverly Crusher": {
    abilities: [
      playerStatic({ triggerMod: { effect: "again", on: "lifeGain" }, label: "Your life gain triggers twice" }),
      triggered(when.gainLife, [fx.addCounters(ref.self, 1)], { label: "You gain life: +1/+1 counter" }),
    ],
  },
  "Ensign Pavel Chekov": {
    abilities: [
      triggered(
        when.entersSelf,
        fx.forEachPlayer(ref.eachOpponent, (p, n) => [
          fx.exileTop(p, STRANGE_NEW_WORLDS, `e${n}`),
          fx.chooseAmong(ref.filtered(ref.stored(`e${n}`), { types: ["Land"] }), ref.you, `l${n}`, {
            anyZone: true,
            prompt: "A land card you may play",
          }),
          fx.grantPlay(ref.stored(`l${n}`), { forever: true }),
        ]),
        { label: "Strange new worlds: each opponent exiles the top X, you may play one of their lands" },
      ),
    ],
  },
  "Gwyndala, the Progeny": {
    abilities: [
      triggered(when.entersSelf, [fx.createTokens(NEUROFLUX_HEIRLOOM, 1, undefined, "h", ref.self)], {
        label: "A Neuroflux Heirloom attached to it",
      }),
      activated({
        mana: "{2}",
        targets: [target.permanent("t", [], { subtype: "Equipment", controller: "you" }, "Equipment you control")],
        effects: [fx.becomeCopy(ref.permanentsOf(ref.you, { subtype: "Equipment", token: true }), ref.target())],
        label: "Your Equipment tokens become copies of an Equipment",
      }),
    ],
  },
  "Kai Winn, Faithless Leader": {
    asEnters: [fx.chooseForSelf("cardName")],
    abilities: [
      triggered(when.castSpell("opponent", { chosen: "cardName" }), [fx.loseLife(3, ref.eventPlayer)], {
        label: "An opponent casts a spell with the chosen name: they lose 3 life",
      }),
      triggered({ on: "activateAbility", by: "opponent", source: { chosen: "cardName" } }, [fx.loseLife(3, ref.eventPlayer)], {
        label: "An opponent activates an ability of a source with the chosen name: they lose 3 life",
      }),
    ],
  },
  "Lwaxana Troi, Charming Guest": {
    abilities: [
      doesntUntap("self", { may: true }),
      activated({
        mana: "{2}",
        tap: true,
        targets: [target.creature("t", { controller: "you", other: true })],
        effects: [
          fx.modifyWhileTapped(ref.target(), {
            addAbilities: [
              playerStatic({
                triggerMod: { effect: "again", sources: { self: true } },
                label: "Its triggered abilities trigger twice",
              }),
            ],
          }),
        ],
        label: "Another creature's triggers trigger twice while she stays tapped",
      }),
    ],
  },
  "Nog, Ambitious Cadet": {
    // Menace: read from the text.
    abilities: [
      activated({
        mana: "{1}",
        effects: fx.when(
          cond.sourceMatches({ subtype: "Rogue" }),
          fx.modify(
            ref.self,
            {
              setSubtypes: ["Ferengi", "Scout"],
              addAbilities: [triggered(when.tapsSelf, [fx.surveil(2)], { label: "Becomes tapped: surveil 2" })],
            },
            "permanent",
            [3, 4],
          ),
        ),
        label: "A Rogue: becomes a 3/4 Ferengi Scout",
      }),
      activated({
        mana: "{3}",
        effects: fx.when(
          cond.sourceMatches({ subtype: "Scout" }),
          fx.modify(
            ref.self,
            {
              setSubtypes: ["Ferengi", "Officer"],
              addAbilities: [
                playerStatic({ playFrom: { zone: "graveyard", what: "lands" }, label: "You may play lands from your graveyard" }),
                playerStatic({ extraLands: 1, label: "An additional land on each of your turns" }),
              ],
            },
            "permanent",
          ),
        ),
        label: "A Scout: becomes a Ferengi Officer",
      }),
    ],
  },
  "Sylvia Tilly, Joy of Discovery": {
    abilities: [
      triggered(when.entersSelf, [fx.surveil(2)], { label: "Surveil 2" }),
      triggered(
        when.yourCombat,
        fx.mayPay(
          "{1}",
          "pay {1} and exile a card from your graveyard",
          fx.pickFromZone("graveyard", {}, { to: "exile" }, { prompt: "A card to exile" }),
          fx.reflexive([target.creature()], [fx.addCounters(ref.target(), 1)]),
        ),
        {
          condition: cond.amountAtLeast(amount.cardsIn("graveyard"), 1),
          label: "May pay {1} and exile a card from your graveyard: +1/+1 counter",
        },
      ),
    ],
  },
  Xenobotanist: { abilities: [manaAbility(["W", "U", "B", "R", "G"])] },
};
