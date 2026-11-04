/**
 * Music of the 3D arenas (`tools/music.ts`, served on /music/): the 3D board plays its arena's track in a loop, faded
 * in and out, at the music volume (`useAudio().music`), silent with the sound muted (M), paused while the page is
 * hidden. An audio element streams the track (it plays before it is downloaded), routed through the page's audio
 * context when possible: an iPhone ignores an element's own volume.
 * Never in the interface tests (`?fast`, or a browser driven by Playwright without `?music`).
 * Music must never break a game: any error (manifest, file, refused playback) is ignored.
 */
import { useEffect } from "react";
import { create } from "zustand";
import { fastMode } from "../fast";
import { context, unlockAudio, useAudio } from "./sfx";

const BASE = `${import.meta.env.BASE_URL}music/`;
const FADE_IN_S = 2;
const FADE_OUT_S = 1;

const disabled = () =>
  fastMode() || (typeof navigator !== "undefined" && navigator.webdriver && !new URLSearchParams(location.search).has("music"));

let manifest: Promise<Record<string, string>> | null = null;
/** The tracks of the server, read once. */
function tracks(): Promise<Record<string, string>> {
  manifest ??= fetch(`${BASE}manifest.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((m: { tracks?: Record<string, string> } | null) => m?.tracks ?? {})
    .catch(() => ({}));
  return manifest;
}

/** The arena whose track is playing: the settings show the music volume only then. */
export const useMusic = create<{ playing: string | null }>(() => ({ playing: null }));

let el: HTMLAudioElement | null = null;
let gain: GainNode | null = null;
/** The arena asked for (the last call wins), and the file in the element. */
let wanted: string | null = null;
let loaded: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

const target = () => {
  const { music, muted } = useAudio.getState();
  return muted ? 0 : music;
};

function element(): HTMLAudioElement | null {
  if (el) return el;
  try {
    el = new Audio();
    el.loop = true;
    el.preload = "auto";
    const c = context();
    if (c) {
      gain = c.createGain();
      gain.gain.value = 0;
      c.createMediaElementSource(el).connect(gain).connect(c.destination);
    } else el.volume = 0;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) el?.pause();
      else if (useMusic.getState().playing) play();
    });
    useAudio.subscribe(() => {
      if (useMusic.getState().playing) fadeTo(target(), 0.1);
    });
  } catch {
    el = null;
  }
  return el;
}

function fadeTo(level: number, seconds: number): void {
  const c = context();
  if (gain && c) {
    const g = gain.gain;
    g.cancelScheduledValues(c.currentTime);
    g.setValueAtTime(g.value, c.currentTime);
    g.linearRampToValueAtTime(level, c.currentTime + seconds);
  } else if (el) el.volume = level;
}

/** Plays, or waits for the first gesture when the browser refuses (a game resumed on opening the page). */
function play(): void {
  if (!el || document.hidden) return;
  el.play().catch(() => {
    const retry = () => {
      unlockAudio();
      if (useMusic.getState().playing && el?.paused && !document.hidden) el.play().catch(() => {});
    };
    document.addEventListener("pointerdown", retry, { once: true, capture: true });
    document.addEventListener("keydown", retry, { once: true, capture: true });
  });
}

/** State of the player (dev mode): read by the Playwright checks. */
if (import.meta.env.DEV)
  (window as unknown as { __music: () => object }).__music = () => ({
    playing: useMusic.getState().playing,
    src: loaded,
    paused: el?.paused ?? true,
    time: el?.currentTime ?? 0,
    gain: gain ? gain.gain.value : (el?.volume ?? 0),
  });

/** The track of an arena, or silence (`null`): the current one fades out first. */
export function playArenaMusic(arena: string | null): void {
  wanted = arena;
  if (disabled()) return;
  void tracks().then((all) => {
    if (wanted !== arena) return;
    const file = arena ? all[arena] : undefined;
    const a = file ? element() : el;
    if (!a) return;
    clearTimeout(timer);
    if (!file) {
      useMusic.setState({ playing: null });
      fadeTo(0, FADE_OUT_S);
      timer = setTimeout(() => a.pause(), FADE_OUT_S * 1000);
      return;
    }
    const start = () => {
      // The same track again (the next game): it carries on where it stopped.
      if (loaded !== file) {
        a.src = BASE + file;
        loaded = file;
      }
      useMusic.setState({ playing: arena });
      play();
      fadeTo(target(), FADE_IN_S);
    };
    if (loaded && loaded !== file && !a.paused) {
      fadeTo(0, FADE_OUT_S);
      timer = setTimeout(start, FADE_OUT_S * 1000);
    } else start();
  });
}

/** The arena's track while the component is shown (the 3D board). */
export function useArenaMusic(arena: string): void {
  useEffect(() => {
    playArenaMusic(arena);
    return () => playArenaMusic(null);
  }, [arena]);
}
