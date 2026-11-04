/** Star Trek — unique cards (lot C). */
import type { CardType } from "@mtgx/engine";
import {
  activated,
  amount,
  type CardScript,
  chapter,
  cond,
  doesntUntap,
  fx,
  manaAbility,
  NEUROFLUX_HEIRLOOM,
  playerStatic,
  ref,
  STRANGE_NEW_WORLDS,
  spell,
  target,
  triggered,
  when,
} from "./common";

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
