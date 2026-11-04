/** Star Trek — black cards (lot A). */
import type { Amount, Ref } from "@mtgx/engine";
import {
  ARTIFACT_CREATURE,
  ARTIFACT_CREATURES_YOU,
  activated,
  amount,
  assimilate,
  BORG,
  type CardScript,
  CREATURE_OR_SPACECRAFT,
  chapter,
  cond,
  fromGraveyard,
  fx,
  investigate,
  KLINGON_WARRIOR,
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
  TREASURE,
  target,
  triggered,
  triggeredModal,
  when,
} from "./common";

const ARTIFACT_OR_CREATURE = { types: ["Artifact" as const, "Creature" as const] };
const ANOTHER_ARTIFACT_OR_CREATURE_YOU = { ...ARTIFACT_OR_CREATURE, controller: "you" as const, other: true };
/** Life lost this turn by the designated player. */
const lifeLostBy = (p: Ref): Amount => ({ kind: "turnEvents", query: { event: "lifeLoss", sum: true }, of: p });
/** "Whenever one or more cards leave your graveyard". */
const LEAVE_YOUR_GRAVEYARD = when.zoneChange(["graveyard"], { whose: "you" });

export const BLACK: Record<string, CardScript> = {
  "Armus, Skin of Evil": {
    // Menace: read from the text.
    abilities: [
      triggered(when.yourEndStep, [fx.discard(2, ref.target())], {
        targets: [target.player("t", "opponent")],
        label: "An opponent discards two cards",
      }),
      activated({
        mana: "{2}{B}",
        discardSelf: true,
        fromHand: true,
        targets: [target.creature()],
        effects: [fx.pump(ref.target(), -4, -4)],
        label: "Discard: a creature gets -4/-4",
      }),
    ],
  },
  "Assault Drone": {
    abilities: [staticAbility(ARTIFACT_CREATURES_YOU, { power: 1 }, { label: "Artifact creatures get +1/+0" })],
  },
  "Automated Warfare System": {
    abilities: [
      triggered(
        when.attacksSelf,
        [
          fx.sacrifice(ref.you, ANOTHER_ARTIFACT_OR_CREATURE_YOU, 1, { optional: true, store: "s" }),
          ...fx.when(cond.v("s"), fx.draw(1)),
        ],
        { label: "May sacrifice another creature or artifact: draw" },
      ),
    ],
  },
  "Bat'leth": {
    abilities: [
      triggered(when.entersSelf, [fx.pump(ref.target(), -2, -2)], {
        targets: [target.creature("t", { controller: "opponent" })],
        label: "An opposing creature gets -2/-2",
      }),
      // Equip {2}: read from the text.
      staticAbility("attached", { power: 2 }, { label: "+2/+0" }),
    ],
  },
  "Battle-Scarred Survivalist": {
    abilities: [
      triggered(when.dies({ types: ["Creature"], other: true }), [fx.addCounters(ref.self, 1)], {
        oncePerTurn: true,
        label: "Another creature dies: +1/+1 counter (once each turn)",
      }),
    ],
  },
  Blastoneuron: {
    abilities: [
      triggered(
        when.entersSelf,
        [
          fx.exileCard(ref.target(), { name: "b" }),
          fx.copyToken(ref.stored("b"), { addKeywords: ["haste"], sacrificeAtEndStep: true }),
        ],
        {
          targets: [
            target.cardInGraveyard(
              "t",
              { types: ["Creature"], maxManaValue: 3 },
              "you",
              "creature card with mana value 3 or less",
            ),
          ],
          label: "A hasty token copy of a creature card from your graveyard",
        },
      ),
      triggered(LEAVE_YOUR_GRAVEYARD, fx.drain(1), { batched: true, label: "Cards leave your graveyard: drain 1" }),
    ],
  },
  "Cha'DIch Investigator": {
    abilities: [triggered(when.entersSelf, [fx.createTokens(KLINGON_WARRIOR)], { label: "A 2/1 Klingon Warrior with haste" })],
  },
  "Collation Trimatrix": {
    abilities: [
      activated({
        tapOthers: { filter: ARTIFACT_CREATURES_YOU, count: 3, includeSelf: true },
        effects: [fx.draw(1), fx.loseLife(1)],
        label: "Tap three artifact creatures: draw, lose 1 life",
      }),
    ],
  },
  "Collective Drone": { cda: { power: amount.count(ARTIFACT_CREATURES_YOU) } },
  "Commander Raffi Musiker": {
    abilities: [
      triggeredModal(when.entersSelf, [
        mode(
          "Exile up to one card from a graveyard, 2 life",
          [target.upTo(1, target.cardInGraveyard("t", {}, "any", "card in a graveyard"))],
          [fx.exile(ref.target()), fx.gainLife(2)],
        ),
        mode("Investigate, lose 2 life", [], [investigate(), fx.loseLife(2)]),
      ]),
    ],
  },
  "D'Ghor Bloodletter": {
    abilities: [
      triggeredModal(when.entersSelf, [
        mode("All other creatures get -1/-1", [], [fx.pumpAll({ types: ["Creature"], other: true }, -1, -1)]),
        mode("Each player sacrifices a creature", [], [fx.sacrifice(ref.eachPlayer, { types: ["Creature"] })]),
      ]),
    ],
  },
  "Death Is Irrelevant": {
    abilities: [
      staticAbility(
        ARTIFACT_CREATURES_YOU,
        { addKeywords: ["indestructible"] },
        { label: "Artifact creatures are indestructible" },
      ),
      triggered(when.yourEndStep, [assimilate(ref.target())], {
        targets: [target.cardInGraveyard("t", { types: ["Creature"] }, "any", "creature card in a graveyard")],
        label: "Assimilate a creature card from a graveyard",
      }),
    ],
  },
  "The Destruction of Praxis": {
    spell: spell(
      [],
      [
        fx.pumpAll({ types: ["Creature"] }, amount.neg(STRANGE_NEW_WORLDS), amount.neg(STRANGE_NEW_WORLDS)),
        ...fx.when(cond.amountAtLeast(STRANGE_NEW_WORLDS, 6), fx.createTokens(KLINGON_WARRIOR, 2)),
      ],
    ),
  },
  "De-evolve": {
    enchant: { filter: { types: ["Creature"] }, label: "creature" },
    abilities: [
      staticAbility(
        "attached",
        { power: -4, addKeywords: ["cantBlock"], setSubtypes: ["Salamander"] },
        { label: "-4/-0, can't block, a Salamander" },
      ),
      triggered({ on: "step", step: "upkeep", whose: "any" }, [fx.exile(ref.attached)], {
        condition: cond.threshold,
        label: "Threshold: exile the enchanted creature",
      }),
    ],
  },
  "Eject the Warp Core": {
    kicker: kicker("{0}", { sacrifice: ARTIFACT_OR_CREATURE }),
    spell: spell(
      [target.creature()],
      [...fx.ifElse(cond.kicked, [fx.pump(ref.target(), -6, -6)], [fx.pump(ref.target(), -2, -2)])],
    ),
  },
  "Elim Garak, Simple Tailor": {
    abilities: [triggered(when.faceDilemma, fx.drain(2), { label: "Dilemma: each opponent loses 2 life, you gain 2" })],
  },
  "Fugitive Listener": {
    abilities: [triggered(when.entersSelf, [fx.discard(1, ref.eachOpponent)], { label: "Each opponent discards a card" })],
  },
  "Gabriel Lorca, Mirror Menace": {
    abilities: [
      triggered(when.faceDilemma, fx.mayPay("{B}", "return it to your hand", fx.toHand(ref.self)), {
        fromGraveyard: true,
        label: "Dilemma: pay {B} to return it from your graveyard",
      }),
    ],
  },
  "General Chang, Cold Warrior": {
    abilities: [
      activated({
        mana: "{1}",
        sacrificeOther: { filter: { types: ["Creature"] }, includeSelf: true },
        effects: [fx.addCountersAll({ subtype: "Klingon", controller: "you" }, 1)],
        label: "Sacrifice a creature: a +1/+1 counter on each of your Klingons",
      }),
    ],
  },
  "Georgiou, Terran Emperor": {
    abilities: [
      playerStatic({ cantLose: "life", label: "You don't lose for having 0 or less life" }),
      triggered(
        when.yourEndStep,
        [fx.loseLife(3), fx.draw(1), ...fx.when(cond.not(cond.lifeAtLeast(1)), fx.createTokens(OFFICER, 10))],
        { label: "Lose 3 life and draw; at 0 or less, ten Officers" },
      ),
    ],
  },
  "A Good Day to Die": {
    spell: spell(
      [target.creature()],
      [fx.pump(ref.target(), 2, 0), fx.whenThisTurn(when.diesSelf, ref.target(), [fx.draw(1)], { label: "It dies: draw" })],
    ),
  },
  "Grand Nagus Zek": {
    abilities: [
      staticAbility(
        "self",
        { power: 1, toughness: 1 },
        { per: { subtype: "Treasure", controller: "you" }, label: "+1/+1 per Treasure" },
      ),
      triggered(when.dies({ types: ["Creature"], other: true }), [fx.createTokens(TREASURE)], {
        oncePerTurn: true,
        label: "Another creature dies: a Treasure (once each turn)",
      }),
    ],
  },
  "Gul Dukat, Colonial Prefect": {
    abilities: [
      triggered(
        when.eachEndStep,
        [
          ...fx.forEachPlayer(ref.eachOpponent, (p, n) => [fx.loseLife(lifeLostBy(p), p, `lost${n}`)]),
          fx.gainLife(amount.plus(...Array.from({ length: 6 }, (_, n) => amount.v(`lost${n}`)))),
        ],
        { label: "Each opponent loses the life they lost this turn, you gain that much" },
      ),
    ],
  },
  "He's Dead, Jim": {
    spell: spell([target.creature()], [fx.destroy(ref.target()), fx.surveil(1)]),
  },
  "Hive Mind Coprocessor": {
    abilities: [
      staticAbility(
        ARTIFACT_CREATURES_YOU,
        {
          addAbilities: [
            triggered(when.combatDamageToPlayer, fx.mayPayLife(1, "draw a card", fx.draw(1)), {
              label: "Combat damage to a player: pay 1 life to draw",
            }),
          ],
        },
        { label: "Artifact creatures: combat damage, pay 1 life to draw" },
      ),
    ],
  },
  "Impossible Choice": {
    spell: modal(
      mode(
        "Surgical Separation: destroy a creature, its controller creates two Officers",
        [target.creature()],
        [fx.createTokens(OFFICER, 2, ref.controllerOf(ref.target())), fx.destroy(ref.target())],
      ),
      mode("Remain Fused: you draw two, each player loses 2 life", [], [fx.draw(2), fx.loseLife(2, ref.eachPlayer)]),
    ),
  },
  "In the Pale Moonlight": {
    abilities: [
      chapter([1], [fx.sacrifice(ref.eachOpponent, { types: ["Creature"], token: false })]),
      chapter([2], [investigate()]),
      chapter(
        [3],
        [
          fx.sacrifice(ref.you, ARTIFACT_OR_CREATURE, 1, { optional: true, store: "s" }),
          ...fx.when(cond.v("s"), fx.createTokens(ROMULAN, 2)),
        ],
      ),
    ],
  },
  "Obsidian Order Operative": {
    abilities: [triggered(when.faceDilemma, fx.drain(1), { label: "Dilemma: each opponent loses 1 life, you gain 1" })],
  },
  "Organic Avulsion Unit": {
    abilities: [
      activated({
        mana: "{2}",
        effects: [fx.pumpAll(ARTIFACT_CREATURES_YOU, 0, 0, ["menace"])],
        label: "Artifact creatures gain menace",
      }),
    ],
  },
  "Overflow Submatrix": {
    abilities: [
      playerStatic({
        playFrom: {
          zone: "graveyard",
          filter: ARTIFACT_CREATURE,
          what: "spells",
          oncePerTurn: true,
          finality: true,
          during: "yourTurn",
        },
        label: "Once during each of your turns, an artifact creature spell from your graveyard",
      }),
    ],
  },
  "Pattern Buffer Preservation": {
    // Beam me up: read from the text.
    spell: spell([], [fx.lookAtTop(2, { count: 1, exact: true, rest: "graveyard" })]),
  },
  "Relentless Drednok": {
    // Lifelink: read from the text.
    abilities: [
      activated({
        mana: "{2}{B}",
        exileSelf: true,
        fromGraveyard: true,
        effects: [fx.draw(1), fx.loseLife(1)],
        label: "Exile it from your graveyard: draw, lose 1 life",
      }),
    ],
  },
  "Resistance Is Futile": {
    spell: modal(
      mode("Destroy a nonartifact creature", [target.creature("t", { notTypes: ["Artifact"] })], [fx.destroy(ref.target())]),
      mode(
        "Return an artifact creature card with mana value 3 or less",
        [target.cardInGraveyard("g", { ...ARTIFACT_CREATURE, maxManaValue: 3 }, "you", "artifact creature card")],
        [fx.toBattlefield(ref.target("g"))],
      ),
    ),
  },
  "Rogue Artificial Intelligence": {
    // Basic landcycling: read from the text.
    abilities: [
      triggeredModal(when.entersSelf, [mode("You gain 3 life", [], [fx.gainLife(3)]), mode("Surveil 2", [], [fx.surveil(2)])]),
    ],
  },
  "Salt Vampire": {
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
            store: "e",
          }),
          ...fx.when(cond.v("e"), fx.draw(1, ref.target())),
        ],
        {
          targets: [target.player("t", "opponent")],
          label: "Looks at an opponent's hand: they exile a nonland card, then draw",
        },
      ),
    ],
  },
  "Sela, Tal Shiar Paradox": {
    abilities: [
      triggered(when.attacksSelf, [fx.exile(ref.target())], {
        targets: [target.upTo(1, target.cardInGraveyard("t", {}, "any", "card in a graveyard"))],
        label: "Exiles up to one card from a graveyard",
      }),
      triggered(LEAVE_YOUR_GRAVEYARD, [fx.createTappedTokens(ROMULAN, 1)], {
        batched: true,
        label: "Cards leave your graveyard: a tapped Romulan",
      }),
    ],
  },
  "Storied Veteran": {
    castOptions: [fromGraveyard({ finality: true })],
    abilities: [staticAbility("self", { addKeywords: ["cantBlock"] }, { label: "Can't block" })],
  },
  "Stray from History": {
    spell: modal(
      mode(
        "Rewrite the Past: return one or two creature and/or Spacecraft cards",
        [target.between(1, 2, target.cardInGraveyard("t", CREATURE_OR_SPACECRAFT, "you", "creature or Spacecraft card"))],
        [fx.toHand(ref.target())],
      ),
      mode(
        "Repair the Timeline: an opponent reveals their hand, you exile a nonland card",
        [target.player("p", "opponent")],
        [
          fx.reveal(ref.handOf(ref.target("p"))),
          fx.discard(1, ref.target("p"), { chooser: "controller", filter: { notTypes: ["Land"] }, exile: true }),
        ],
      ),
    ),
  },
  "Tal Shiar Operative": {
    abilities: [
      triggeredModal(when.attacksSelf, [
        mode(
          "A creature of yours gains deathtouch",
          [target.creature("t", { controller: "you" })],
          [fx.pump(ref.target(), 0, 0, ["deathtouch"])],
        ),
        mode("Surveil 1", [], [fx.surveil(1)]),
      ]),
    ],
  },
  "Tell Me What You See": {
    abilities: [
      triggered(
        when.entersSelf,
        [
          ...fx.mayForStore(ref.target(), "let them draw a card", "d", fx.draw(1)),
          ...fx.when(cond.not(cond.v("d")), fx.loseLife(4, ref.target()), fx.surveil(1)),
        ],
        {
          targets: [target.player("t", "opponent")],
          label: "The opponent lets you draw, otherwise loses 4 life and you surveil 1",
        },
      ),
      triggered(when.faceDilemma, fx.may("return it to your hand", fx.toHand(ref.self)), {
        label: "Dilemma: may return it to your hand",
      }),
    ],
  },
  "Tenacious Drone": {
    abilities: [triggered(when.diesSelf, [fx.createTokens(BORG)], { label: "A 1/1 Borg" })],
  },
  "Test of Loyalty": {
    spell: modal(
      mode(
        "Plain, Simple Garak: exile a card from a graveyard, draw",
        [target.cardInGraveyard("t", {}, "any", "card in a graveyard")],
        [fx.exile(ref.target()), fx.draw(1)],
      ),
      mode(
        "Of the Obsidian Order: return a creature card",
        [target.cardInGraveyard("g", { types: ["Creature"] }, "you", "creature card")],
        [fx.toHand(ref.target("g"))],
      ),
    ),
  },
  "U.S.S. Reliant, From Hell's Heart": {
    abilities: [when.entersSelf, when.combatDamageToPlayer].map((trigger) =>
      triggered(trigger, [fx.toBattlefield(ref.target(), { counters: { kind: "finality", n: 1 } })], {
        targets: [
          target.cardInGraveyard("t", { types: ["Creature"], maxManaValue: 4 }, "you", "creature card with mana value 4 or less"),
        ],
        label: "A creature card with mana value 4 or less returns with a finality counter",
      }),
    ),
  },
  "Vengeance Mission": {
    abilities: [
      triggered(
        when.dies({ types: ["Creature"] }),
        [
          fx.counters(ref.self, "quest", 1),
          ...fx.ifElse(cond.counterAtLeast("quest", 7), [fx.loseLife(2, ref.target())], [fx.loseLife(1, ref.target())]),
        ],
        { targets: [target.player("t", "opponent")], label: "A creature dies: quest counter, an opponent loses life" },
      ),
    ],
  },
};
