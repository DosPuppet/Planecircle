/**
 * Generates the native client's C# protocol types (dtogen, `packages/native-host/src/dtogen`).
 *
 * Usage: npm run native-dtogen -- [--out <file.g.cs>] [--check <file.g.cs>]
 *   --out    writes the file (the native client's `src/Planecircle.Core/Protocol/Generated/Protocol.g.cs`)
 *   --check  fails if the file differs from what would be generated
 *   neither  prints the hash, the number of types and the warnings
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generate, nativeOptions } from "../packages/native-host/src/dtogen/dtogen";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};

const result = generate(nativeOptions(root));
for (const w of result.warnings) console.warn(`warning: ${w}`);
console.log(`${result.types} types, hash ${result.hash}`);
const out = arg("--out");
if (out) {
  writeFileSync(resolve(out), result.code);
  console.log(`written: ${resolve(out)}`);
}
const check = arg("--check");
if (check && readFileSync(resolve(check), "utf8") !== result.code) {
  console.error(`${check} is out of date: npm run native-dtogen -- --out ${check}`);
  process.exit(1);
}
