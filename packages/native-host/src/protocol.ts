/**
 * Messages between the native client (Planecircle Native: Godot, C#) and its host process, one JSON object per line
 * over stdin (`HostIn`) and stdout (`HostOut`), UTF-8 without BOM.
 *
 * The host runs the games against the AI (`LocalGame`, shared with the web worker) and relays the online games (the
 * server's WebSocket protocol, unchanged): the native client has a single transport. The upstream messages are carried
 * unchanged inside envelopes (`local`, `online`), so the client reads the same shapes as the web client.
 *
 * `gen`: generation of the game, advanced by each `start`, `resume` and `online.connect`; a message of an older
 * generation (a game left behind still sending its last frames) is dropped by the client.
 */
import type { FromWorker, ToWorker } from "@mtgx/client/protocol";
import type { ClientMessage, ServerMessage } from "@mtgx/server/protocol";

/** Version of this host protocol: advanced on any incompatible change of `HostIn`/`HostOut`. */
export const HOST_PROTOCOL = 1;

type Worker<T extends ToWorker["type"]> = Extract<ToWorker, { type: T }>;

/** A game against the AI: the worker's message without the card definitions (the host bundles the card database). */
export type HostStart = Omit<Worker<"start">, "defs">;
/** Resume of a saved local game. */
export type HostResume = Omit<Worker<"resume">, "defs">;

export type HostIn =
  | HostStart
  | HostResume
  | Worker<"decision">
  | Worker<"settings">
  | Worker<"export">
  | Worker<"pause">
  /**
   * Connects to a Planecircle server (`ws://` or `wss://…/ws`). The `create`, `join` and `rejoin` messages sent then get
   * their `version` from the host (protocol, rules, `client: "native"`).
   */
  | { type: "online.connect"; url: string }
  | { type: "online.send"; message: ClientMessage }
  | { type: "online.close" }
  /** Stops the host (closing stdin does too). */
  | { type: "shutdown" };

export type OnlineState = "connecting" | "open" | "closed" | "failed";

export type HostOut =
  /**
   * First message: the versions the host was built with. `dto`: hash of the C# types generated from this protocol
   * (dtogen, `ProtocolInfo.Hash` in the client): different, the host and the client were built from different commits.
   */
  | { type: "ready"; host: number; protocol: number; rules: number; build: string; dto: string }
  /** A message of the local game (the worker's). */
  | { type: "local"; gen: number; message: FromWorker }
  /** A message of the server, unchanged. */
  | { type: "online"; gen: number; message: ServerMessage }
  /** Connection state of the online game; `failed`/`closed` carry the reason (English, for the logs). */
  | { type: "online.state"; gen: number; state: OnlineState; reason?: string }
  /** A request the host could not read or handle (English, for the logs). */
  | { type: "fault"; message: string };
