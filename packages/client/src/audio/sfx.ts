/**
 * Sound effects (Web Audio): recorded samples (decoded and cached buffers, randomly drawn variants, slight pitch
 * variation) and synthesized cues (synth.ts, a chunk loaded on demand); safeguards against cacophony.
 * Sound must never break a game: any error (file, decoding, refused context) is ignored.
 */
import { create } from "zustand";
import type { Shape } from "./scenes";
import { SOUND_FILES, SOUNDS, type SoundDef, type SoundKey } from "./sounds";

const BASE = `${import.meta.env.BASE_URL}sounds/`;
/** Minimum gap between two plays of the same sound. */
const MIN_GAP_MS = 60;
const MAX_VOICES = 12;
/** Synthesized cues at once, the ones to come included (each is some ten nodes for a second or so). */
const MAX_CUES = 32;
const CUE_MS = 1200;
const STORAGE_KEY = "planecircle.audio";

// ---------------------------------------------------------------------------
// Settings (preference specific to this browser)
// ---------------------------------------------------------------------------

interface AudioSettings {
  /** Sound effects. */
  volume: number;
  /** Music of the 3D arenas (music.ts). */
  music: number;
  /** Both silent (M). */
  muted: boolean;
}

const level = (v: unknown, otherwise: number) => (typeof v === "number" ? Math.min(1, Math.max(0, v)) : otherwise);

function loadSettings(): AudioSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<AudioSettings> | null;
    return { volume: level(raw?.volume, 0.7), music: level(raw?.music, 0.5), muted: raw?.muted === true };
  } catch {
    return { volume: 0.7, music: 0.5, muted: false };
  }
}

export const useAudio = create<AudioSettings & { setVolume(v: number): void; setMusic(v: number): void; toggleMute(): void }>(
  (set, get) => {
    const save = () => {
      try {
        const { volume, music, muted } = get();
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ volume, music, muted }));
      } catch {
        // storage unavailable (private browsing…): setting not kept
      }
    };
    return {
      ...loadSettings(),
      setVolume(volume) {
        set({ volume, muted: volume === 0 ? get().muted : false });
        save();
      },
      setMusic(music) {
        set({ music, muted: music === 0 ? get().muted : false });
        save();
      },
      toggleMute() {
        set({ muted: !get().muted });
        save();
      },
    };
  },
);

// ---------------------------------------------------------------------------
// Playback
// ---------------------------------------------------------------------------

let ctx: AudioContext | null = null;
/** The volume of the effects; and what they play into: a limiter, for the moments when everything happens at once. */
let master: GainNode | null = null;
let mix: AudioNode | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const lastPlayed = new Map<SoundKey, number>();
let voices = 0;
/** When each synthesized cue is over, more or less. */
let cues: number[] = [];

/** Log of the sounds played (dev mode): checked by the Playwright tests. */
const devLog: string[] | null = import.meta.env.DEV ? [] : null;
if (devLog) (window as unknown as { __sfxLog: string[] }).__sfxLog = devLog;

/** The page's audio context (one for the sound effects and the music), created suspended until the first gesture. */
export function context(): AudioContext | null {
  if (ctx) return ctx;
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.connect(ctx.destination);
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -4;
    limit.knee.value = 0;
    limit.ratio.value = 20;
    limit.attack.value = 0.001;
    limit.release.value = 0.12;
    // (A compressor makes up for what it takes, whatever comes in: 2.3 dB here, taken back.)
    const even = ctx.createGain();
    even.gain.value = 0.77;
    limit.connect(even).connect(master);
    mix = limit;
    applyVolume();
  } catch {
    ctx = null;
  }
  return ctx;
}

function applyVolume(): void {
  const { volume, muted } = useAudio.getState();
  if (master) master.gain.value = muted ? 0 : volume;
}
useAudio.subscribe(applyVolume);

function load(file: string): Promise<AudioBuffer | null> {
  let p = buffers.get(file);
  if (!p) {
    const c = context();
    p = c
      ? fetch(BASE + file)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
          .then((data) => c.decodeAudioData(data))
          .catch(() => null)
      : Promise.resolve(null);
    buffers.set(file, p);
  }
  return p;
}

/**
 * Browsers block sound until the user has interacted with the page:
 * the context is resumed on the first gesture (called by the listeners of main.tsx).
 */
export function unlockAudio(): void {
  const c = context();
  if (c?.state === "suspended") c.resume().catch(() => {});
}

let synthModule: Promise<typeof import("./synth") | null> | null = null;
/** The synthesizer, loaded once (its own chunk). */
const synth = () => {
  synthModule ??= import("./synth").catch(() => null);
  return synthModule;
};

/** Loads every sound in advance (start of the game), so that they play without latency. */
export function preloadSounds(): void {
  for (const f of SOUND_FILES) void load(f);
  void synth();
}

/** The place where the sounds are heard: an arena of the 3D board (its room, its effects ready to be heard), or none. */
export function enterRoom(arena: string | null): void {
  void synth().then((m) => {
    const c = context();
    if (!m || !c || !mix) return;
    try {
      m.setRoom(c, mix, arena);
      if (arena) m.warmScenes(c);
    } catch {
      // carry on with the room as it was
    }
  });
}

export interface Play {
  /** Seconds from now. */
  delay?: number;
  gain?: number;
  /** Minimum gap from the same sound (ms), for who counts its sounds itself. */
  gap?: number;
  /** The 3D board: what it is made of, how strong, how long, from which side. */
  shape?: Shape;
}

export function playSound(key: SoundKey, opts: Play = {}): void {
  const { muted, volume } = useAudio.getState();
  if (muted || volume === 0) return;
  const c = context();
  if (!c) return;
  const now = performance.now() + (opts.delay ?? 0) * 1000;
  // (The last one may be yet to come.)
  if (Math.abs(now - (lastPlayed.get(key) ?? Number.NEGATIVE_INFINITY)) < (opts.gap ?? MIN_GAP_MS)) return;
  lastPlayed.set(key, now);
  const def: SoundDef = SOUNDS[key];
  devLog?.push(key);
  const startAt = () => c.currentTime + Math.max(0, (now - performance.now()) / 1000);
  const side = opts.shape?.side ?? 0;
  if (!("files" in def)) {
    cues = cues.filter((end) => end > performance.now());
    if (cues.length >= MAX_CUES) return;
    cues.push(now + CUE_MS);
    void synth().then((m) => {
      if (!m || !mix) return;
      try {
        const gain = def.volume * (opts.gain ?? 1);
        if ("scene" in def) m.playScene(c, mix, def.scene, startAt(), gain, opts.shape);
        else m.playSynth(c, mix, def.synth, startAt(), gain, side);
      } catch {
        // playback impossible: carry on without sound
      }
    });
    return;
  }
  const file = def.files[Math.floor(Math.random() * def.files.length)] as string;
  void load(file).then((buffer) => {
    if (!buffer || !mix || voices >= MAX_VOICES) return;
    try {
      const src = c.createBufferSource();
      src.buffer = buffer;
      if (!def.steady) src.playbackRate.value = 0.95 + Math.random() * 0.1;
      const gain = c.createGain();
      gain.gain.value = Math.min(1, def.volume * (opts.gain ?? 1));
      if (side && c.createStereoPanner) {
        const pan = c.createStereoPanner();
        pan.pan.value = side;
        // (A mono sound is 3 dB softer in the middle of a panner than without one.)
        if (buffer.numberOfChannels === 1) gain.gain.value = Math.min(1.4, gain.gain.value * Math.SQRT2);
        src.connect(gain).connect(pan).connect(mix);
      } else src.connect(gain).connect(mix);
      voices += 1;
      src.onended = () => {
        voices -= 1;
      };
      src.start(startAt());
    } catch {
      // playback impossible: carry on without sound
    }
  });
}
