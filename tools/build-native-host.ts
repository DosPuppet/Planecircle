/**
 * Host process of the native client (Planecircle Native): a single CommonJS file `packages/native-host/dist/host.cjs`
 * (engine, cards, AI and ws included), run by the official `node.exe` shipped with the game. CommonJS: no ESM loader
 * at startup, and the door stays open to a V8 startup snapshot. The commit is written into the file (`MTGX_BUILD`, sent
 * in the host's `ready` message).
 *
 * Usage: npm run build:native-host [-- --out <file>]
 */
import { execSync } from "node:child_process";
import { statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { generate, nativeOptions } from "../packages/native-host/src/dtogen/dtogen";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outArg = process.argv.indexOf("--out");
const outfile =
  outArg > 0 && process.argv[outArg + 1]
    ? resolve(process.argv[outArg + 1] as string)
    : join(root, "packages", "native-host", "dist", "host.cjs");

let commit = "unknown";
try {
  commit = execSync("git rev-parse --short HEAD", { cwd: root }).toString().trim();
  if (execSync("git status --porcelain", { cwd: root }).toString().trim()) commit += "+modified";
} catch {
  // Outside a git repository: unknown version.
}
// Hash of the C# protocol types generated from this commit (the client checks it against its own).
const dto = generate(nativeOptions(root)).hash;

await build({
  entryPoints: [join(root, "packages", "native-host", "src", "main.ts")],
  outfile,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  sourcemap: "linked",
  // Optional native dependencies of ws: absent, ws does without them.
  external: ["bufferutil", "utf-8-validate"],
  define: { MTGX_BUILD: JSON.stringify(commit), MTGX_DTO_HASH: JSON.stringify(dto) },
  logLevel: "warning",
});
console.log(
  `Native host compiled: ${outfile} (${(statSync(outfile).size / 1_048_576).toFixed(1)} MB, ${commit}, protocol types ${dto})`,
);
