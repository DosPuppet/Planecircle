import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { generate, nativeOptions, pascal } from "../src/dtogen/dtogen";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/** Places where the generated C# keeps the raw JSON on purpose (dev sandbox, tutorial scenarios, opaque records). */
const EXPECTED_WARNINGS = [
  /^tuple at HostInStartSandboxValue/,
  /^mixed union AiLevel \| ScriptAction\[\] at ScenarioSpecOpponentPlays/,
  /^tuple at FromWorkerSaved/,
  /^mixed union string \| \{ card: string;.* at ScenarioSideBattlefieldItem/,
  /^mixed union string \| true \| undefined at \w+CustomArt/,
  /^mixed union boolean \| "upTo" \| undefined at TargetOptionCountX/,
  /^tuple at ManaCostHybridItem/,
];

describe("dtogen: C# protocol types of the native client", () => {
  const result = generate(nativeOptions(root));

  it("maps every protocol type, raw JSON only where expected", () => {
    const unexpected = result.warnings.filter((w) => !EXPECTED_WARNINGS.some((re) => re.test(w)));
    expect(unexpected).toEqual([]);
    for (const name of ["HostIn", "HostOut", "GameView", "PendingView", "Decision", "GameEvent", "ChoiceRequest"])
      expect(result.code).toContain(`record ${name}\n`);
  }, 60_000);

  it("is deterministic (the hash the host sends in ready)", () => {
    expect(generate(nativeOptions(root)).hash).toBe(result.hash);
  }, 60_000);

  it("names C# members from wire names", () => {
    expect(pascal("tapForMana")).toBe("TapForMana");
    expect(pascal("online.state")).toBe("OnlineState");
    expect(pascal("+1/+1")).toBe("_11");
    expect(pascal("first strike")).toBe("FirstStrike");
  });
});
