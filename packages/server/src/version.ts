/**
 * Which client versions the server accepts (`create`, `join`, `rejoin`).
 *
 * - The web client runs the engine itself (games against the AI, replays) and shares its bundle with the server: it must
 *   match the protocol and the rules exactly, otherwise it reloads the page.
 * - The native client (Planecircle Native, `packages/native-host`) runs no rules in an online game (the server is
 *   authoritative): it must match the protocol, and its rules must not be older than `MIN_NATIVE_RULES`. A server can
 *   raise that floor to require a native update (a view change that an older native client misreads without a protocol
 *   change).
 */
import { msg, RULES_VERSION } from "@mtgx/engine";
import { type ClientVersion, PROTOCOL_VERSION } from "./protocol";

/** Oldest rules version of a native client the server accepts. */
export const MIN_NATIVE_RULES = 212;

/** Why a client version is refused (player-facing, `msg`), or null when it is accepted. */
export function versionRefusal(v: ClientVersion | undefined): string | null {
  if (v?.client === "native") {
    if (v.protocol === PROTOCOL_VERSION && typeof v.rules === "number" && v.rules >= MIN_NATIVE_RULES) return null;
    return msg("This version of Planecircle Native cannot play on this server: update the game.");
  }
  if (v?.protocol === PROTOCOL_VERSION && v?.rules === RULES_VERSION) return null;
  return msg("A new version of Planecircle is available: reload the page.");
}

/** Public versions of the server (`GET /native/info`): what a native client checks before connecting. */
export function nativeInfo(build: string): { protocol: number; rules: number; minNativeRules: number; build: string } {
  return { protocol: PROTOCOL_VERSION, rules: RULES_VERSION, minNativeRules: MIN_NATIVE_RULES, build };
}
