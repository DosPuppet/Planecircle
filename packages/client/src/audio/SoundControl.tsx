/**
 * Sound setting: speaker (muted / on, shortcut M), volume, and a panel to listen to every sound; the music volume
 * while a 3D arena plays its track.
 */
import { msg } from "@mtgx/engine";
import { useState } from "react";
import { ManaCost } from "../board/Card";
import { Dialog } from "../Dialog";
import { useLocalize, useT } from "../localize";
import { useMusic } from "./music";
import { playSound, preloadSounds, unlockAudio, useAudio } from "./sfx";
import { SOUND_LABELS, SOUNDS, type SoundKey } from "./sounds";

const KEYS = Object.keys(SOUND_LABELS) as SoundKey[];
const ofTheBoard = (key: SoundKey) => "scene" in SOUNDS[key];
const COLORS = [
  ["W", msg("White")],
  ["U", msg("Blue")],
  ["B", msg("Black")],
  ["R", msg("Red")],
  ["G", msg("Green")],
  ["C", msg("Colorless")],
] as const;

/** Every sound of the game, one button each: to set the volume, and to judge the sounds. */
function SoundTest({ onClose }: { onClose: () => void }) {
  const t = useT();
  const loc = useLocalize();
  // The sounds of the 3D board take the color and the strength of what is seen.
  const [color, setColor] = useState("R");
  const [power, setPower] = useState(0.5);
  const button = (key: SoundKey) => (
    <button
      key={key}
      type="button"
      className="btn small"
      onClick={() => {
        unlockAudio();
        playSound(key, ofTheBoard(key) ? { shape: { color, power } } : {});
      }}
    >
      ♪ {loc(SOUND_LABELS[key])}
    </button>
  );
  return (
    <Dialog title={t("Sounds of the game")} className="wide" onClose={onClose}>
      <div className="sound-test">{KEYS.filter((key) => !ofTheBoard(key)).map(button)}</div>
      <h3>{t("Effects of the 3D board")}</h3>
      <div className="sound-shape">
        {COLORS.map(([c, name]) => (
          <button
            key={c}
            type="button"
            className="btn small"
            aria-pressed={color === c}
            aria-label={loc(name)}
            title={loc(name)}
            onClick={() => setColor(c)}
          >
            <ManaCost cost={`{${c}}`} />
          </button>
        ))}
        <label>
          {t("Strength")}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={power}
            onChange={(e) => setPower(Number(e.currentTarget.value))}
          />
        </label>
      </div>
      <div className="sound-test">{KEYS.filter(ofTheBoard).map(button)}</div>
      <div className="modal-actions">
        <button type="button" className="btn primary" onClick={onClose}>
          {t("Close")}
        </button>
      </div>
    </Dialog>
  );
}

const SPEAKER = "M4 9v6h4l5 4V5L8 9H4z";
const WAVES = "M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12";
const CROSS = "M16.5 9.5l5 5M21.5 9.5l-5 5";

export function SoundControl() {
  const { volume, muted, setVolume, toggleMute } = useAudio();
  const silent = muted || volume === 0;
  const [testing, setTesting] = useState(false);
  const t = useT();
  return (
    <div className="sound-control">
      <button
        type="button"
        className="sound-toggle"
        onClick={toggleMute}
        aria-label={silent ? t("Turn sound on") : t("Mute sound")}
        title={silent ? t("Turn sound on (M)") : t("Mute sound (M)")}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d={SPEAKER} fill="currentColor" />
          <path d={silent ? CROSS : WAVES} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={muted ? 0 : volume}
        onChange={(e) => setVolume(Number(e.target.value))}
        aria-label={t("Sound effects volume")}
      />
      <button
        type="button"
        className="sound-toggle"
        onClick={() => {
          preloadSounds();
          setTesting(true);
        }}
        aria-label={t("Listen to the sounds of the game")}
        title={t("Listen to the sounds of the game")}
      >
        ♪
      </button>
      {testing && <SoundTest onClose={() => setTesting(false)} />}
    </div>
  );
}

/** Music volume of the 3D arena (music.ts): only while its track plays; silent too with the sound muted. */
export function MusicControl() {
  const playing = useMusic((s) => s.playing !== null);
  const { music, muted, setMusic } = useAudio();
  const t = useT();
  if (!playing) return null;
  return (
    <div className="music-control" title={t("Music of the arena")}>
      <span>{t("Music")}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={muted ? 0 : music}
        onChange={(e) => setMusic(Number(e.target.value))}
        aria-label={t("Music volume")}
      />
    </div>
  );
}
