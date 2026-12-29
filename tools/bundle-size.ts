/**
 * Size budget of the interface bundle (PLAN-C in docs/history.md, lot C3): builds the client (`vite build`) and checks the
 * size of each chunk. The game worker must not embed the cards (it receives their definitions).
 *
 * Usage: npx tsx tools/bundle-size.ts   (run by `npm run verify`)
 */
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";

const KB = 1024;
/** Maximum size of each chunk (name prefix → bytes). */
const BUDGET: Record<string, number> = {
  "game.worker": 600 * KB,
  // Engine and card scripts: 2299 KB after PLAN-M M8b, 2303 KB after M9a (2026-10-11); 2390 KB with the glossary
  // (2026-10-20: entries and their forms, needed by any rules text shown, so not worth a lazy chunk); 2453 KB with
  // 208 Star Trek cards (2026-11-04), about 2500 KB expected with the whole set and Stardates.
  index: 2550 * KB,
  cards: 6500 * KB,
  // Cards of the Commander decks (EDH pseudo-set, PLAN-E): 551 KB with nine precons (07/10/2026), 841 KB with fifteen
  // (2026-10-09); beyond about 1 MB, load them on demand (PLAN-E, principle 1).
  commander: 1000 * KB,
  // French catalogs (PLAN-I): 712 KB with 8,806 texts (2026-10-08), loaded at start-up (French is the default).
  locales: 900 * KB,
  vendor: 450 * KB,
  // Printings table (deck builder), loaded on demand; 466 KB with the Commander cards (07/10/2026).
  printings: 600 * KB,
  // Animated table (PLAN-V, raw WebGL), loaded on demand: a missing chunk means it was merged into the application.
  backdrop: 12 * KB,
  // 3D board (PLAN-W), loaded only when it is drawn: three.js (557 KB, 2026-10-21; 714 KB with the arena's loaders in
  // W5: glTF, KTX2, HDR and the meshopt decoder) and the board's code (18 KB in W3, 31 KB in W5; 120 KB with the effects
  // of PLAN-AC, 2026-12-29: their scenes and their three shaders).
  three: 780 * KB,
  Board3D: 140 * KB,
  // The dioramas, each loaded with its own arena: 102 KB the shrine, 120 KB the neon city after its rebuild (PLAN-AA,
  // 2026-12-22), 113 KB the tavern (PLAN-AB, the same day). What they share (the image chain, the lamps, the noise) is
  // one more lazy chunk, 21 KB.
  shrine: 120 * KB,
  neon: 140 * KB,
  tavern: 130 * KB,
  // Synthesized sound cues (audio/synth.ts), loaded on demand. (PLAN-AC: the sounds of the 3D board's effects, 21 KB with
  // them, computed rather than downloaded.)
  synth: 26 * KB,
  // QR code reader (jsQR, 127 KB), loaded only by the camera scanner without a native detector (Safari).
  qrscan: 140 * KB,
};

/**
 * Stylesheet (PLAN-V): 56.5 KB before the MTGA restyle, 59 KB after it, 60.4 KB with the phone portrait layout,
 * 62.1 KB with the safe areas and the phone deck editor, 65.6 KB with the Arena-style home screen (2026-10-15; the old
 * home rules stay for the online and tutorial menus), 68.2 KB with the online room where each player chooses their deck
 * (2026-10-27). A change deletes the rules it replaces.
 */
const CSS_BUDGET: Record<string, number> = {
  index: 69 * KB,
};

execSync("npm run build -w @mtgx/client", { stdio: "pipe" });
const dir = new URL("../packages/client/dist/assets/", import.meta.url);
const all = readdirSync(dir);
const errors: string[] = [];
const sizes: string[] = [];
for (const [ext, budget] of [
  [".js", BUDGET],
  [".css", CSS_BUDGET],
] as const) {
  const files = all.filter((f) => f.endsWith(ext));
  for (const [prefix, max] of Object.entries(budget)) {
    const file = files.find((f) => f.startsWith(`${prefix}-`));
    const name = ext === ".js" ? prefix : `${prefix}${ext}`;
    if (!file) {
      errors.push(`chunk ${name} not found`);
      continue;
    }
    const size = statSync(new URL(file, dir)).size;
    sizes.push(`${name} ${Math.round(size / KB)} KB`);
    if (size > max) errors.push(`${name}: ${Math.round(size / KB)} KB, budget ${Math.round(max / KB)} KB`);
  }
}
// Lazy chunks: neither loaded by the page (script, modulepreload) nor reached by a static import from it, otherwise they
// would weigh on every first load (three.js for the 3D board, PLAN-W, is about 700 KB).
const LAZY = ["backdrop", "synth", "qrscan", "printings", "three", "Board3D", "tavern", "shrine", "neon"];
const html = readFileSync(new URL("../index.html", dir), "utf8");
const eager = new Set<string>();
const queue = [...html.matchAll(/(?:src|href)="\/assets\/([\w.-]+\.js)"/g)].map((m) => m[1] as string);
while (queue.length) {
  const file = queue.pop() as string;
  if (eager.has(file) || !all.includes(file)) continue;
  eager.add(file);
  // Static imports only (`import{…}from"./x.js"`, `import"./x.js"`, `export…from`); `import("./x.js")` is lazy.
  const code = readFileSync(new URL(file, dir), "utf8");
  for (const m of code.matchAll(/(?:^|[;}\n])\s*(?:import|export)\s*(?:[^;"'`()]*?from\s*)?["']\.\/([\w.-]+\.js)["']/g))
    queue.push(m[1] as string);
}
for (const file of eager)
  if (LAZY.some((prefix) => file.startsWith(`${prefix}-`))) errors.push(`${file} is loaded with the page: it must stay lazy`);
// A scripted card in the worker means that it imports @mtgx/cards (CLAUDE.md rule, "Bundle").
const worker = all.find((f) => f.startsWith("game.worker-"));
if (worker && readFileSync(new URL(worker, dir), "utf8").includes("Luminous Rebuke"))
  errors.push("the worker embeds the cards (@mtgx/cards imported)");
console.log(
  `bundle: ${sizes.join(", ")}; loaded with the page: ${[...eager].map((f) => f.replace(/-[\w-]{8}\.js$/, "")).join(", ")}`,
);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
