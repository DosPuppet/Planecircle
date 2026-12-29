/**
 * Synthesized sound cues (Web Audio), loaded on demand by sfx.ts: the musical and magical sounds of the game, while the
 * physical ones (cards, shuffle, lands, tokens) stay recorded samples (sounds.ts). Everything is in D, so the cues sound
 * like one family (`instruments.ts`). Small random detuning keeps repeats alive. The sounds of the 3D board's effects are
 * in `scenes.ts`, in the same chunk.
 */
import { bell, brass, busOf, envelope, heardFrom, noise, osc, pad, pluck, retune, thump, voice } from "./instruments";

export { setRoom } from "./instruments";
export { playScene, warmScenes } from "./scenes";

export type SynthId =
  | "castW"
  | "castU"
  | "castB"
  | "castR"
  | "castG"
  | "castC"
  | "castM"
  | "ability"
  | "counter"
  | "attack"
  | "block"
  | "hit"
  | "hitHeavy"
  | "heal"
  | "dies"
  | "command"
  | "poison"
  | "turn"
  | "click"
  | "error"
  | "win"
  | "lose";

/** Plays cue `id` at context time `t`, `gain` × its own level, on `out`, heard from `side` (-1: left, 1: right). */
export function playSynth(c: BaseAudioContext, out: AudioNode, id: SynthId, t: number, gain = 1, side = 0): void {
  const b = heardFrom(busOf(c, out), t, side);
  retune();
  const g = (x: number) => x * gain;
  switch (id) {
    // Casting: a timbre per color of mana.
    case "castW": // bells, D major triad
      [74, 78, 81].forEach((n, i) => {
        bell(b, t + i * 0.07, n, { gain: g(0.12), index: 1.2, dur: 1.4 });
      });
      noise(b, t, { type: "highpass", freq: 6000, dur: 0.6, gain: g(0.03), send: 0.6 });
      break;
    case "castU": // glass, a flowing descending phrase, and water
      [88, 83, 79, 76].forEach((n, i) => {
        bell(b, t + i * 0.06, n, { ratio: 2, index: 0.8, gain: g(0.08), dur: 0.9 });
      });
      noise(b, t, { type: "bandpass", freq: 900, to: 2400, q: 3, dur: 0.5, gain: g(0.05), attack: 0.08 });
      break;
    case "castB": // low drone and a dark metal note
      pad(b, t, [38, 45], { dur: 1.1, gain: g(0.06), attack: 0.12, cutoff: 600 });
      bell(b, t, 50, { ratio: 1.41, index: 3, gain: g(0.14), dur: 1.4, send: 0.6 });
      break;
    case "castR": // brass stab and crackle
      brass(b, t, 62, { gain: g(0.1), dur: 0.45 });
      brass(b, t, 69, { gain: g(0.08), dur: 0.45 });
      for (let i = 0; i < 6; i++)
        noise(b, t + 0.03 + Math.random() * 0.35, {
          type: "bandpass",
          freq: 2500 + Math.random() * 2500,
          q: 4,
          dur: 0.03,
          gain: g(0.1),
        });
      break;
    case "castG": // wooden fifths, and the ground
      [62, 69, 74].forEach((n, i) => {
        pluck(b, t + i * 0.06, n, { gain: g(0.2) });
      });
      thump(b, t, { from: 90, to: 55, gain: g(0.25), dur: 0.3 });
      break;
    case "castC": // a metal chime
      bell(b, t, 81, { ratio: 2.76, index: 1.5, gain: g(0.1), dur: 1.2 });
      bell(b, t + 0.05, 88, { ratio: 2.76, index: 1, gain: g(0.06), dur: 1 });
      break;
    case "castM": // golden arpeggio
      [74, 76, 81, 86].forEach((n, i) => {
        bell(b, t + i * 0.05, n, { gain: g(0.1), index: 1.4, dur: 1.2 });
      });
      pad(b, t, [62, 69], { dur: 1, gain: g(0.025), attack: 0.2, cutoff: 2400 });
      break;
    case "ability":
      bell(b, t, 81, { gain: g(0.08), index: 1, dur: 0.6 });
      bell(b, t + 0.07, 86, { gain: g(0.06), index: 1, dur: 0.7 });
      break;
    case "counter": // the spell falls apart: glass falling, and a whoosh down
      [86, 81, 77].forEach((n, i) => {
        bell(b, t + i * 0.06, n, { ratio: 2, index: 1.5, gain: g(0.08), dur: 0.5 });
      });
      noise(b, t, { type: "bandpass", freq: 3000, to: 300, q: 2, dur: 0.5, gain: g(0.12), attack: 0.02 });
      break;
    case "attack": // war drums and a low horn
      thump(b, t, { from: 110, to: 45, gain: g(0.5) });
      thump(b, t + 0.17, { from: 110, to: 45, gain: g(0.45) });
      brass(b, t + 0.05, 50, { gain: g(0.1), dur: 0.7 });
      noise(b, t, { type: "bandpass", freq: 500, to: 1800, q: 1.5, dur: 0.35, gain: g(0.07), attack: 0.1 });
      break;
    case "block": // metal clang
      bell(b, t, 57, { ratio: 1.41, index: 4, gain: g(0.18), dur: 0.7, send: 0.35 });
      thump(b, t, { from: 160, to: 70, gain: g(0.3), dur: 0.15 });
      noise(b, t, { type: "highpass", freq: 3500, dur: 0.12, gain: g(0.08) });
      break;
    case "hit":
      thump(b, t, { from: 140, to: 50, gain: g(0.55), dur: 0.25 });
      noise(b, t, { type: "lowpass", freq: 1400, dur: 0.12, gain: g(0.2) });
      break;
    case "hitHeavy":
      thump(b, t, { from: 100, to: 32, gain: g(0.8), dur: 0.5 });
      noise(b, t, { type: "lowpass", freq: 700, to: 150, dur: 0.45, gain: g(0.3) });
      break;
    case "heal": // rising bells, D major
      [74, 78, 81, 86].forEach((n, i) => {
        bell(b, t + i * 0.08, n, { gain: g(0.09), index: 0.9, dur: 1.2, send: 0.6 });
      });
      pad(b, t, [62, 66, 69], { dur: 1.1, gain: g(0.02), attack: 0.3, cutoff: 2500 });
      break;
    case "dies": // two falling minor notes, and dust
      pluck(b, t, 57, { gain: g(0.18), dur: 0.9, send: 0.5 });
      pluck(b, t + 0.16, 53, { gain: g(0.16), dur: 1.1, send: 0.5 });
      noise(b, t + 0.05, { type: "lowpass", freq: 2500, to: 200, dur: 0.9, gain: g(0.08), attack: 0.1, send: 0.4 });
      break;
    case "command": // a commander returns: glass rising
      [81, 86, 88, 93].forEach((n, i) => {
        bell(b, t + i * 0.05, n, { ratio: 2, index: 0.7, gain: g(0.07), dur: 0.9 });
      });
      break;
    case "poison": // bubbles and a sour interval
      for (let i = 0; i < 4; i++) {
        const at = t + i * 0.07 + Math.random() * 0.03;
        const s = osc(b, "sine", 260 + Math.random() * 180, at, at + 0.15);
        s.frequency.exponentialRampToValueAtTime(700 + Math.random() * 300, at + 0.08);
        const out = voice(b, 0.2);
        envelope(out, at, 0.005, g(0.12), 0.08);
        s.connect(out);
      }
      pad(b, t, [52, 53], { dur: 0.6, gain: g(0.03), attack: 0.05, cutoff: 900 });
      break;
    case "turn": // harp glissando up the D pentatonic, and a soft bell
      [62, 64, 69, 71, 74].forEach((n, i) => {
        pluck(b, t + i * 0.045, n, { gain: g(0.12), dur: 0.8, send: 0.4 });
      });
      bell(b, t + 0.25, 86, { gain: g(0.05), index: 0.8, dur: 1.2 });
      break;
    case "click": {
      const s = osc(b, "sine", 1800, t, t + 0.05);
      s.frequency.exponentialRampToValueAtTime(900, t + 0.02);
      const out = voice(b, 0);
      envelope(out, t, 0.001, g(0.08), 0.025);
      s.connect(out);
      break;
    }
    case "error": // two soft low notes, falling
      pluck(b, t, 64, { gain: g(0.16), dur: 0.25, send: 0.1 });
      pluck(b, t + 0.11, 60, { gain: g(0.16), dur: 0.35, send: 0.1 });
      break;
    case "win": // fanfare: horn call, then bells and a D major chord
      [62, 69, 74].forEach((n, i) => {
        brass(b, t + i * 0.18, n, { gain: g(0.1), dur: 0.5 });
      });
      [78, 81, 86].forEach((n) => {
        bell(b, t + 0.6, n, { gain: g(0.09), index: 1.2, dur: 2.4, send: 0.6 });
      });
      brass(b, t + 0.6, 74, { gain: g(0.09), dur: 1.4 });
      pad(b, t + 0.55, [50, 57, 66], { dur: 2.6, gain: g(0.05), attack: 0.3, cutoff: 2200 });
      thump(b, t + 0.6, { from: 90, to: 40, gain: g(0.4), dur: 0.5 });
      break;
    case "lose": // a slow D minor descent
      [69, 65, 62].forEach((n, i) => {
        bell(b, t + i * 0.38, n, { gain: g(0.11), index: 0.9, dur: 1.8, send: 0.7 });
      });
      pad(b, t + 0.1, [50, 53, 57], { dur: 2.8, gain: g(0.05), attack: 0.6, cutoff: 800 });
      break;
  }
}
