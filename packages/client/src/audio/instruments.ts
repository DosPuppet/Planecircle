/**
 * The instruments of the synthesized sounds (Web Audio), shared by the musical cues (`synth.ts`) and the sounds of the 3D
 * board's effects (`scenes.ts`): FM bell, wooden pluck, brass, pad (detuned saws), filtered noise, drum thump, and the
 * matters (`matter.ts`: fire, water, shadow, light, leaves, electricity, rubble, glass). Everything plays into one bus: a
 * reverb (the room of the arena, on the 3D board) and a gentle compressor.
 */
import { type Matter, matterOf, ONCE, RATE } from "./matter";

export interface Bus {
  c: BaseAudioContext;
  dry: AudioNode;
  wet: AudioNode;
  noise: AudioBuffer;
}

/** How a place answers: how long it rings (s), how dull (Hz), how fast it dies away, and what comes back from afar. */
interface Room {
  seconds: number;
  dull: number;
  fall: number;
  echoes?: readonly { after: number; gain: number }[];
}

/** The hall of the plain board; a timbered tavern, warm and short; a shrine in the open, long and clear; a street of towers. */
const ROOMS: Record<string, Room> = {
  plain: { seconds: 2.2, dull: 12_000, fall: 3.2 },
  tavern: { seconds: 1.3, dull: 3200, fall: 3.6 },
  shrine: { seconds: 2.9, dull: 9000, fall: 3.4 },
  neon: {
    seconds: 1.9,
    dull: 5200,
    fall: 4,
    echoes: [
      { after: 0.17, gain: 0.5 },
      { after: 0.39, gain: 0.3 },
    ],
  },
};

/** The answer of a room to a clap: noise that dies away, duller and duller. */
function answer(c: BaseAudioContext, room: Room): AudioBuffer {
  const len = Math.floor(c.sampleRate * room.seconds);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let y = 0;
    for (let i = 0; i < len; i++) {
      const left = 1 - i / len;
      const k = 1 - Math.exp((-2 * Math.PI * room.dull * (0.25 + 0.75 * left)) / c.sampleRate);
      y += k * (Math.random() * 2 - 1 - y);
      d[i] = y * left ** room.fall;
    }
    for (const e of room.echoes ?? []) {
      // (A little later on one side than on the other.)
      const from = Math.floor(c.sampleRate * e.after * (1 + 0.06 * ch));
      const long = Math.floor(c.sampleRate * 0.05);
      for (let i = 0; i < long && from + i < len; i++)
        d[from + i] = (d[from + i] as number) + e.gain * (d[i] as number) * (1 - i / long);
    }
  }
  return ir;
}

const buses = new WeakMap<AudioNode, Bus & { verb: ConvolverNode; room: string }>();
let room = "plain";

/** The place where the sounds of an output are heard: an arena's name, or the plain board. (Some thirty milliseconds.) */
export function setRoom(c: BaseAudioContext, out: AudioNode, name: string | null): void {
  room = name && ROOMS[name] ? name : "plain";
  busOf(c, out);
}

/** The bus of an output: a reverb and a gentle compressor. */
export function busOf(c: BaseAudioContext, out: AudioNode): Bus {
  const known = buses.get(out);
  if (known) {
    if (known.room !== room) {
      known.verb.buffer = answer(c, ROOMS[room] as Room);
      known.room = room;
    }
    return known;
  }
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 3;
  comp.attack.value = 0.005;
  comp.release.value = 0.2;
  comp.connect(out);
  const verb = c.createConvolver();
  verb.buffer = answer(c, ROOMS[room] as Room);
  const wet = c.createGain();
  wet.gain.value = 0.55;
  wet.connect(verb).connect(comp);
  const noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const n = noise.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  const bus = { c, dry: comp, wet, noise, verb, room };
  buses.set(out, bus);
  return bus;
}

/** The same bus heard from a side (-1: left, 1: right), going to another in `time` seconds. */
export function heardFrom(b: Bus, t: number, side: number, to = side, time = 0): Bus {
  if ((!side && !to) || !b.c.createStereoPanner) return b;
  const pan = b.c.createStereoPanner();
  pan.pan.setValueAtTime(side, t);
  if (to !== side && time > 0) pan.pan.linearRampToValueAtTime(to, t + time);
  // (A sound in the middle of two loudspeakers is 3 dB softer through a panner than without one.)
  const even = b.c.createGain();
  even.gain.value = Math.SQRT2;
  even.connect(pan).connect(b.dry);
  return { ...b, dry: even };
}

/** MIDI note → frequency, with a small random detune (cents) shared by a whole cue. */
let detune = 0;
/** A new cue: its own small detune (sixteen cents at most). */
export function retune(): void {
  detune = (Math.random() - 0.5) * 16;
}
export const hz = (note: number) => 440 * 2 ** ((note - 69 + detune / 100) / 12);
// Notes (D-centred): D3 50, A3 57, D4 62, E4 64, F4 65, F#4 66, A4 69, B4 71, C5 72, D5 74, E5 76, F#5 78, A5 81, D6 86.

/** An output for a voice: dry, and `send` to the reverb. */
export function voice(b: Bus, send: number): GainNode {
  const g = b.c.createGain();
  g.gain.value = 0;
  g.connect(b.dry);
  if (send > 0) {
    const s = b.c.createGain();
    s.gain.value = send;
    g.connect(s).connect(b.wet);
  }
  return g;
}

/** Attack then exponential decay. */
export function envelope(g: GainNode, t: number, attack: number, peak: number, decay: number): void {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

export function osc(b: Bus, type: OscillatorType, freq: number, t: number, stop: number): OscillatorNode {
  const o = b.c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.start(t);
  o.stop(stop);
  return o;
}

/** FM bell: inharmonic `ratio` for a bell, 2 for glass, 1.41 for metal. */
export function bell(
  b: Bus,
  t: number,
  note: number,
  o: { dur?: number; gain?: number; ratio?: number; index?: number; send?: number } = {},
) {
  const { dur = 1.6, gain = 0.2, ratio = 3.5, index = 2, send = 0.45 } = o;
  const f = hz(note);
  const car = osc(b, "sine", f, t, t + dur + 0.1);
  const mod = osc(b, "sine", f * ratio, t, t + dur + 0.1);
  const depth = b.c.createGain();
  depth.gain.setValueAtTime(f * index, t);
  depth.gain.exponentialRampToValueAtTime(f * 0.02, t + dur);
  mod.connect(depth).connect(car.frequency);
  const out = voice(b, send);
  envelope(out, t, 0.004, gain, dur);
  car.connect(out);
}

/** Wooden pluck (marimba): the fundamental and a short fourth harmonic. */
export function pluck(b: Bus, t: number, note: number, o: { dur?: number; gain?: number; send?: number } = {}) {
  const { dur = 0.7, gain = 0.25, send = 0.25 } = o;
  const f = hz(note);
  const out = voice(b, send);
  envelope(out, t, 0.003, gain, dur);
  osc(b, "sine", f, t, t + dur + 0.1).connect(out);
  const click = voice(b, send);
  envelope(click, t, 0.002, gain * 0.35, dur * 0.18);
  osc(b, "sine", f * 4, t, t + dur * 0.2 + 0.05).connect(click);
}

/** Brass: a sawtooth through a low-pass that opens then closes. */
export function brass(b: Bus, t: number, note: number, o: { dur?: number; gain?: number; send?: number } = {}) {
  const { dur = 0.6, gain = 0.12, send = 0.3 } = o;
  const f = hz(note);
  const lp = b.c.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.value = 2;
  lp.frequency.setValueAtTime(f * 1.2, t);
  lp.frequency.linearRampToValueAtTime(f * 6, t + 0.06);
  lp.frequency.exponentialRampToValueAtTime(f * 2, t + dur);
  const out = voice(b, send);
  envelope(out, t, 0.035, gain, dur);
  for (const cents of [-7, 7]) {
    const s = osc(b, "sawtooth", f, t, t + dur + 0.1);
    s.detune.value = cents;
    s.connect(lp);
  }
  lp.connect(out);
}

/** Pad: detuned saws, slow attack, closed low-pass. */
export function pad(
  b: Bus,
  t: number,
  notes: number[],
  o: { dur?: number; gain?: number; attack?: number; cutoff?: number; send?: number } = {},
) {
  const { dur = 2, gain = 0.05, attack = 0.35, cutoff = 1400, send = 0.6 } = o;
  const lp = b.c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = cutoff;
  const out = voice(b, send);
  envelope(out, t, attack, gain, dur);
  lp.connect(out);
  for (const n of notes)
    for (const cents of [-9, 0, 9]) {
      const s = osc(b, "sawtooth", hz(n), t, t + attack + dur + 0.1);
      s.detune.value = cents;
      s.connect(lp);
    }
}

/** Filtered noise: whoosh, crackle, dust, impact body; `to`: the filter sweeps to this frequency. */
export function noise(
  b: Bus,
  t: number,
  o: {
    dur?: number;
    gain?: number;
    type?: BiquadFilterType;
    freq?: number;
    to?: number;
    q?: number;
    send?: number;
    attack?: number;
  } = {},
) {
  const { dur = 0.3, gain = 0.2, type = "lowpass", freq = 1000, to, q = 0.8, send = 0.2, attack = 0.005 } = o;
  const src = b.c.createBufferSource();
  src.buffer = b.noise;
  src.loop = true;
  const f = b.c.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + attack + dur);
  const out = voice(b, send);
  envelope(out, t, attack, gain, dur);
  src.connect(f).connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + attack + dur + 0.1);
}

/** Drum thump: a sine whose pitch drops. */
export function thump(b: Bus, t: number, o: { from?: number; to?: number; dur?: number; gain?: number; send?: number } = {}) {
  const { from = 130, to = 45, dur = 0.35, gain = 0.6, send = 0.15 } = o;
  const s = osc(b, "sine", from, t, t + dur + 0.1);
  s.frequency.exponentialRampToValueAtTime(to, t + dur * 0.8);
  const out = voice(b, send);
  envelope(out, t, 0.003, gain, dur);
  s.connect(out);
}

const matters = new Map<Matter, AudioBuffer>();

/** The samples of a matter, computed the first time (some twenty milliseconds: `warm` does it beforehand). */
function samples(c: BaseAudioContext, kind: Matter): AudioBuffer {
  let buffer = matters.get(kind);
  if (!buffer) {
    const d = matterOf(kind);
    buffer = c.createBuffer(1, d.length, RATE);
    buffer.getChannelData(0).set(d);
    matters.set(kind, buffer);
  }
  return buffer;
}

/** Computes the matters one after the other, a pause between two: ready before the first effect. */
export function warm(c: BaseAudioContext, kinds: readonly Matter[]): void {
  const [first, ...rest] = kinds;
  if (!first) return;
  samples(c, first);
  setTimeout(() => warm(c, rest), 30);
}

/**
 * A matter, heard for a while: it comes in `attack` seconds (`swell`: slowly then all at once, as what gathers), holds, dies
 * away in `decay`; its pitch goes from `rate` to `rateTo`, its filter from `freq` to `to`.
 */
export function matter(
  b: Bus,
  t: number,
  kind: Matter,
  o: {
    gain?: number;
    attack?: number;
    hold?: number;
    decay?: number;
    swell?: boolean;
    rate?: number;
    rateTo?: number;
    type?: BiquadFilterType;
    freq?: number;
    to?: number;
    q?: number;
    send?: number;
  } = {},
): void {
  const { gain = 0.2, attack = 0.01, hold = 0, decay = 0.4, swell, rate = 1, rateTo, type = "lowpass" } = o;
  const { freq = 9000, to, q = 0.7, send = 0.25 } = o;
  const end = t + attack + hold + decay;
  const src = b.c.createBufferSource();
  src.buffer = samples(b.c, kind);
  src.loop = !ONCE.has(kind);
  src.playbackRate.setValueAtTime(rate, t);
  if (rateTo) src.playbackRate.exponentialRampToValueAtTime(rateTo, end);
  const f = b.c.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, end);
  const out = voice(b, send);
  const g = out.gain;
  g.setValueAtTime(swell ? gain * 0.03 : 0.0001, t);
  if (swell) g.exponentialRampToValueAtTime(gain, t + attack);
  else g.linearRampToValueAtTime(gain, t + attack);
  if (hold) g.setValueAtTime(gain, t + attack + hold);
  g.exponentialRampToValueAtTime(0.0001, end);
  src.connect(f).connect(out);
  src.start(t, src.loop ? Math.random() * 1.8 : 0);
  src.stop(end + 0.05);
}
