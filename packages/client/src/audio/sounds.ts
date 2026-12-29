/**
 * Table of the sound effects: stable key → recorded samples (randomly drawn variants, public/sounds/) for the physical
 * sounds (cards, shuffle, lands, tokens: Kenney CC0 samples, see public/sounds/LICENSE-kenney.txt), or a synthesized
 * cue (synth.ts, loaded on demand) for the musical and magical ones; and the scenes of the 3D board's effects (scenes.ts,
 * played by `fxSounds.ts`), shaped by what is seen: color, strength, length, side. Changing a sound = changing one line
 * here (or its cue). Every key has a label for the listening panel (`SoundTest`).
 */
import { msg } from "@mtgx/engine";
import type { SceneId } from "./scenes";
import type { SynthId } from "./synth";

export type SoundDef =
  | {
      files: string[];
      /** Relative volume (0 to 1), before the master volume. */
      volume: number;
      /** No pitch variation (jingles). */
      steady?: boolean;
    }
  | { synth: SynthId; volume: number }
  | { scene: SceneId; volume: number };

const range = (prefix: string, ids: (string | number)[]) => ids.map((i) => `${prefix}${i}.ogg`);
const synth = (id: SynthId, volume = 1): SoundDef => ({ synth: id, volume });
const scene = (id: SceneId, volume = 1): SoundDef => ({ scene: id, volume });

export const SOUNDS = {
  shuffle: { files: ["card-shuffle.ogg"], volume: 0.6 },
  draw: { files: range("card-slide-", [1, 2, 3, 5]), volume: 0.55 },
  land: { files: range("card-place-", [1, 2, 3, 4]), volume: 0.7 },
  // Casting: the card slides onto the stack, and a cue of the color of its mana.
  cast: { files: range("card-shove-", [1, 2, 3, 4]), volume: 0.55 },
  castW: synth("castW"),
  castU: synth("castU", 1.4),
  castB: synth("castB", 1.7),
  castR: synth("castR", 2),
  castG: synth("castG"),
  castC: synth("castC", 1.6),
  castM: synth("castM"),
  resolve: { files: range("card-place-", [1, 2, 3, 4]), volume: 0.55 },
  ability: synth("ability"),
  counter: synth("counter", 1.4),
  attack: synth("attack"),
  block: synth("block"),
  hit: synth("hit"),
  hitHeavy: synth("hitHeavy"),
  heal: synth("heal"),
  dies: synth("dies"),
  token: { files: range("chip-lay-", [1, 2, 3]), volume: 0.7 },
  attach: { files: ["metalClick.ogg"], volume: 0.5 },
  // Commander (PLAN-E): a commander rejoins the command zone.
  command: synth("command"),
  poison: synth("poison"),
  turn: synth("turn"),
  tap: { files: range("card-shove-", [1, 2, 3, 4]), volume: 0.25 },
  click: synth("click"),
  error: synth("error"),
  win: synth("win"),
  lose: synth("lose"),
  // The effects of the 3D board. (Volumes: measured, so that none covers another.)
  invoke: scene("invoke"),
  gather: scene("gather"),
  flight: scene("flight"),
  blast: scene("blast"),
  lunge: scene("lunge", 1.3),
  blow: scene("blow", 1.6),
  wound: scene("wound", 1.15),
  hurt: scene("hurt", 1.1),
  mend: scene("mend", 0.7),
  arrive: scene("arrive", 1.1),
  landing: scene("landing", 1.15),
  alight: scene("alight"),
  descend: scene("descend", 0.9),
  settle: scene("settle"),
  condense: scene("condense", 1.1),
  burn: scene("burn", 0.7),
  exile: scene("exile", 0.75),
  bounce: scene("bounce", 1.1),
  phase: scene("phase", 0.7),
  stomp: scene("stomp", 1.5),
  grow: scene("grow", 0.95),
  wither: scene("wither"),
  flip: scene("flip", 0.85),
  bind: scene("bind", 0.95),
  shatter: scene("shatter", 0.8),
  mana: scene("mana", 1.7),
  crown: scene("crown", 0.9),
  breeze: scene("breeze", 1.1),
  finale: scene("finale", 0.8),
} satisfies Record<string, SoundDef>;

export type SoundKey = keyof typeof SOUNDS;

export const SOUND_FILES: string[] = [
  ...new Set(Object.values(SOUNDS as Record<string, SoundDef>).flatMap((s) => ("files" in s ? s.files : []))),
];

/** Labels of the listening panel, in the order of the game. */
export const SOUND_LABELS: Record<SoundKey, string> = {
  shuffle: msg("Shuffle"),
  draw: msg("ctx:sound|Draw"),
  land: msg("Land"),
  cast: msg("Cast"),
  castW: msg("White spell"),
  castU: msg("Blue spell"),
  castB: msg("Black spell"),
  castR: msg("Red spell"),
  castG: msg("Green spell"),
  castC: msg("Colorless spell"),
  castM: msg("Multicolored spell"),
  resolve: msg("Permanent arrives"),
  ability: msg("Ability"),
  counter: msg("Countered"),
  attack: msg("Attack"),
  block: msg("Block"),
  hit: msg("Hit"),
  hitHeavy: msg("Heavy hit"),
  heal: msg("Life gain"),
  dies: msg("Dies"),
  token: msg("Token"),
  attach: msg("Attach"),
  command: msg("Back to the command zone"),
  poison: msg("Poison"),
  turn: msg("Your turn"),
  tap: msg("Tap"),
  click: msg("Click"),
  error: msg("Error"),
  win: msg("Victory"),
  lose: msg("Defeat"),
  invoke: msg("Spell circle"),
  gather: msg("Magic gathers"),
  flight: msg("Magic flies"),
  blast: msg("Magic strikes"),
  lunge: msg("Fighter lunges"),
  blow: msg("Fighter strikes"),
  wound: msg("Opponent struck"),
  hurt: msg("You are struck"),
  mend: msg("Life rises"),
  arrive: msg("Card flies in"),
  landing: msg("Card lands"),
  alight: msg("Enchantment settles"),
  descend: msg("Planeswalker descends"),
  settle: msg("Land settles"),
  condense: msg("Token takes shape"),
  burn: msg("Card burns away"),
  exile: msg("Card exiled"),
  bounce: msg("Card back to hand"),
  phase: msg("Card phases out"),
  stomp: msg("Attacker stomps"),
  grow: msg("Counters added"),
  wither: msg("Harmful counters"),
  flip: msg("Card turns over"),
  bind: msg("Takes hold of a card"),
  shatter: msg("Spell shatters"),
  mana: msg("Mana flows"),
  crown: msg("Crown"),
  breeze: msg("A turn begins"),
  finale: msg("Winner's lights"),
};
