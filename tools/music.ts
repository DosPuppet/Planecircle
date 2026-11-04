/**
 * Music of the 3D arenas: a local folder of tracks, one per arena, copied into `data/music/` (outside Git), served on
 * /music/ by the game server and by Vite in development (`MTGX_MUSIC_DIR` for another directory). The 3D board plays
 * its arena's track in a loop (`client/src/audio/music.ts`).
 *
 * File names: the arena's id at the start of the name, case-insensitive ("Tavern.mp3", "neon_city.mp3",
 * "shrine-v2.ogg"); MP3, Ogg or M4A. One track per arena: two files for the same arena, or a file matching none, stop
 * the tool. An arena without a file has no music.
 *
 * Each track is copied as `<arena>.<hash>.<ext>` (hash of its content: the browser keeps it for a year) and listed in
 * `manifest.json` (`{ version: 1, tracks: { <arena>: <file> } }`); the files no longer listed are deleted.
 *
 * Usage: npm run music -- <folder> [--out data/music]
 */
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { ARENAS_3D } from "../packages/client/src/boardThemes";

const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const OUT = outIdx >= 0 ? (args[outIdx + 1] ?? "") : process.env.MTGX_MUSIC_DIR || "data/music";
const SRC = args.find((a, i) => !a.startsWith("--") && (outIdx < 0 || i !== outIdx + 1));
if (!SRC || !existsSync(SRC) || !OUT) {
  console.error("Usage: npm run music -- <folder> [--out data/music]");
  process.exit(1);
}

/** The arena whose id starts the file's name. */
const musicArena = (name: string) => ARENAS_3D.find((a) => name.toLowerCase().startsWith(a));

const found = new Map<string, string>();
const problems: string[] = [];
for (const name of readdirSync(SRC).sort()) {
  const ext = extname(name).toLowerCase();
  if (![".mp3", ".ogg", ".m4a"].includes(ext)) continue;
  const arena = musicArena(name);
  if (!arena) problems.push(`${name}: no arena (its name must start with ${ARENAS_3D.join(", ")})`);
  else if (found.has(arena)) problems.push(`${name}: a second track for ${arena} (${found.get(arena)})`);
  else found.set(arena, name);
}
if (problems.length || !found.size) {
  for (const p of problems) console.error(p);
  if (!found.size) console.error(`No track in ${resolve(SRC)}.`);
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });
const tracks: Record<string, string> = {};
for (const [arena, name] of found) {
  const file = join(SRC, name);
  const hash = createHash("md5").update(readFileSync(file)).digest("hex").slice(0, 8);
  const out = `${arena}.${hash}${extname(name).toLowerCase()}`;
  if (!existsSync(join(OUT, out))) {
    copyFileSync(file, join(OUT, out));
    chmodSync(join(OUT, out), 0o644);
  }
  tracks[arena] = out;
  console.log(`${arena}: ${name} -> ${out}`);
}
const kept = new Set([...Object.values(tracks), "manifest.json"]);
for (const name of readdirSync(OUT))
  if (!kept.has(name)) {
    unlinkSync(join(OUT, name));
    console.log(`deleted: ${name}`);
  }
writeFileSync(join(OUT, "manifest.json"), `${JSON.stringify({ version: 1, tracks }, null, 2)}\n`);
console.log(`${Object.keys(tracks).length} track(s) in ${resolve(OUT)}.`);
