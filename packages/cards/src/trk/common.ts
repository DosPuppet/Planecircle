/**
 * Star Trek (TRK) building blocks: tokens and the set's mechanics. The DSL, the common tokens and the Edge of
 * Eternities pieces (Station, Spacecraft, Planets) come from eoe/common.ts.
 */
import {
  type Amount,
  type Condition,
  dsl,
  type Effect,
  type ModeDef,
  msg,
  type ObjectFilter,
  type Ref,
  type TokenSpec,
} from "@mtgx/engine";
import { creature } from "../fdn/common";

export * from "../eoe/common";

const { amount, cond, equipAbility, manaAbility, oneOrMore, staticAbility, triggered, when } = dsl;

/** Officer: 1/1 red creature. */
export const OFFICER = creature("Officer", ["R"], ["Officer"], 1, 1);

/** Borg: 1/1 colorless artifact creature. */
export const BORG: TokenSpec = {
  name: "Borg",
  colors: [],
  types: ["Artifact", "Creature"],
  subtypes: ["Borg"],
  power: 1,
  toughness: 1,
};

/** Romulan: 2/2 black creature. */
export const ROMULAN = creature("Romulan", ["B"], ["Romulan"], 2, 2);

/** Klingon Warrior: 2/1 red creature with haste. */
export const KLINGON_WARRIOR = creature("Klingon Warrior", ["R"], ["Klingon", "Warrior"], 2, 1, { keywords: ["haste"] });

/** Illusion: 3/3 colorless artifact creature. */
export const ILLUSION_3: TokenSpec = {
  name: "Illusion",
  colors: [],
  types: ["Artifact", "Creature"],
  subtypes: ["Illusion"],
  power: 3,
  toughness: 3,
};

/** Worm: 2/2 red and green creature with "This token can't block." */
export const WORM = creature("Worm", ["R", "G"], ["Worm"], 2, 2, {
  keywords: ["cantBlock"],
  text: "This token can't block.",
});

/** Porthos: legendary 1/1 green Dog (Captain Jonathan Archer). */
export const PORTHOS = creature("Porthos", ["G"], ["Dog"], 1, 1, { legendary: true });

/** Murf: legendary 0/1 green Ooze Slug with indestructible (Rok-Tahk). */
export const MURF = creature("Murf", ["G"], ["Ooze", "Slug"], 0, 1, { legendary: true, keywords: ["indestructible"] });

/** New Planet: Planet land token with "{T}: Add one mana of any color." (always created tapped). */
export const NEW_PLANET: TokenSpec = {
  name: "New Planet",
  colors: [],
  types: ["Land"],
  subtypes: ["Planet"],
  abilities: [manaAbility(["W", "U", "B", "R", "G"])],
  text: "{T}: Add one mana of any color.",
};

/** "Create a tapped Planet land token named New Planet with '{T}: Add one mana of any color.'" */
export const newPlanet = (n = 1) => dsl.fx.createTappedTokens(NEW_PLANET, n);

/** Neuroflux Heirloom: colorless Equipment, "Equipped creature gets +1/+1", equip {2} (Gwyndala). */
export const NEUROFLUX_HEIRLOOM: TokenSpec = {
  name: "Neuroflux Heirloom",
  colors: [],
  types: ["Artifact"],
  subtypes: ["Equipment"],
  abilities: [
    staticAbility("attached", { power: 1, toughness: 1 }, { label: "+1/+1" }),
    equipAbility({ mana: "{2}", label: msg("Equip {cost}", { cost: "{2}" }) }),
  ],
  text: "Equipped creature gets +1/+1.\nEquip {2}",
};

/** Officers you control (Captain Jean-Luc Picard, Captain Benjamin Sisko). */
export const OFFICERS_YOU = { types: ["Creature" as const], subtype: "Officer", controller: "you" as const };

/** "Planet card" (Final Frontier, Genesis Device, Warp Speed): "a basic land card or Planet card". */
export const BASIC_OR_PLANET = { anyOf: [{ types: ["Land" as const], basic: true }, { subtype: "Planet" }] };

/** An artifact creature (both types: `types` alone is "one of these types"). */
export const ARTIFACT_CREATURE: ObjectFilter = { types: ["Artifact"], anyOf: [{ types: ["Creature"] }] };

/** Artifact creatures you control (the Borg). */
export const ARTIFACT_CREATURES_YOU: ObjectFilter = { ...ARTIFACT_CREATURE, controller: "you" };

/**
 * Strange new worlds: the number of differently named lands you control (each land counted once, unless its English
 * name is that of a land already counted).
 */
export const STRANGE_NEW_WORLDS: Amount = amount.distinctNames({ types: ["Land"], controller: "you" });

/**
 * Federation: the number of creature types among non-Borg creatures you control (a Borg doesn't count at all, even with
 * other types; a changeling is a Borg).
 */
export const FEDERATION: Amount = amount.creatureTypesAmong({
  types: ["Creature"],
  controller: "you",
  not: { subtype: "Borg" },
});

/** "If you faced a dilemma this turn"; the number of dilemmas you've faced this turn. */
export const FACED_DILEMMA: Condition = cond.facedDilemma;
export const DILEMMAS_THIS_TURN: Amount = amount.turnEvents({ event: "dilemma", who: "you" });

/** Creatures you control have total power 8 or greater. */
export const TOTAL_POWER_8: Condition = cond.amountAtLeast(amount.totalPower({ types: ["Creature"], controller: "you" }), 8);

/**
 * "Whenever you attack while creatures you control have total power 8 or greater": the total is read as the attackers
 * are declared (release notes), not on resolution.
 */
export const whenYouAttackWithPower8 = (effects: Parameters<typeof triggered>[1], opts: Parameters<typeof triggered>[2] = {}) =>
  triggered(when.attackWith(1), effects, { ...opts, triggerCondition: TOTAL_POWER_8 });

/** "Choose two —" (700.2): every pair of modes, in printed order (target ids must differ from one mode to the other). */
export const chooseTwo = (...modes: Parameters<typeof oneOrMore>): ModeDef[] => oneOrMore(...modes).filter((m) => m.chosen === 2);

/**
 * Assimilate (Star Trek): "put it onto the battlefield under your control with a +1/+1 counter. It's a Borg artifact
 * creature and loses all other creature types" (it keeps its other types and subtypes, release notes).
 */
export const assimilate = (what: Ref): Effect =>
  dsl.fx.toBattlefield(what, {
    underYourControl: true,
    counters: { kind: "+1/+1", n: 1 },
    addTypes: ["Artifact", "Creature"],
    setSubtypes: ["Borg"],
  });
