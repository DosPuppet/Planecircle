/**
 * Messages between the native client (Planecircle Native: Godot, C#) and its host process, one JSON object per line
 * over stdin (`HostIn`) and stdout (`HostOut`), UTF-8 without BOM.
 *
 * The host runs the games against the AI (`LocalGame`, shared with the web worker) and relays the online games (the
 * server's WebSocket protocol, unchanged): the native client has a single transport. The upstream messages are carried
 * unchanged inside envelopes (`local`, `online`), so the client reads the same shapes as the web client; an update also
 * carries what the web client derives from it (`enrich`: log, sounds, 3D effects).
 *
 * `gen`: generation of the game, advanced by each `start`, `resume` and `online.connect`; a message of an older
 * generation (a game left behind still sending its last frames) is dropped by the client.
 *
 * The C# types of the client are generated from these (dtogen): run `npm run native-dtogen` after a change.
 */
import type { DeckEntries, DeckValidation, ParsedDeck } from "@mtgx/cards";
import type { Cue } from "@mtgx/client/event-sounds";
import type { Fx3d } from "@mtgx/client/fxmap";
import type { LogLine } from "@mtgx/client/i18n";
import type { FromWorker, ToWorker } from "@mtgx/client/protocol";
import type { CardFace, Color, Format, GameEvent, GameRecord, GameView } from "@mtgx/engine";
import type { ClientMessage, ServerMessage } from "@mtgx/server/protocol";

/** The card catalog file the `catalog` request writes (its C# types are generated with the protocol's). */
export type { Catalog } from "@mtgx/cards/catalog";

/** Version of this host protocol: advanced on any incompatible change of `HostIn`/`HostOut`. */
export const HOST_PROTOCOL = 1;

type Worker<T extends ToWorker["type"]> = Extract<ToWorker, { type: T }>;

/** A game against the AI: the worker's message without the card definitions (the host bundles the card database). */
export type HostStart = Omit<Worker<"start">, "defs">;
/** Resume of a saved local game. */
export type HostResume = Omit<Worker<"resume">, "defs">;

/** A deck as the rules read it (English names). */
export interface DeckParts {
  commander?: DeckEntries;
  main: DeckEntries;
  sideboard?: DeckEntries;
}

export type HostRequest =
  /** Writes the card catalog (`@mtgx/cards/catalog`, about 6 MB of JSON) to `path`. */
  | { kind: "catalog"; path: string }
  /** The French catalog of every text (engine, server, cards, web client), keyed by the English text. */
  | { kind: "locales" }
  | { kind: "validate"; deck: DeckParts; format?: Format }
  /** Reads a decklist text (MTGA, MTGO, English or French names). */
  | { kind: "parse"; text: string }
  | { kind: "serialize"; deck: DeckParts & { name?: string }; format?: "mtga" | "plain"; lang?: "en" | "fr" }
  /** A share link (`<origin>/#deck=1.…`), the same as the web client's. */
  | { kind: "link"; deck: DeckParts & { name?: string }; origin: string }
  /** The decklist text carried by a share link (or its fragment); null if it is not one. */
  | { kind: "decode"; link: string }
  /** Completes the main deck to `size` with basic lands in proportion to the colored pips; null if it cannot. */
  | { kind: "autoLands"; main: DeckEntries; size: number; identity?: Color[] }
  /** Why a sideboarded deck is refused between two games of a BO3 (same cards in total), null if it is accepted. */
  | { kind: "swapError"; original: DeckParts; next: DeckParts; format?: Format }
  /** Opens a recorded game for viewing (replaces the previous one). */
  | { kind: "replay"; record: GameRecord }
  /** One step of the open replay, from a player's point of view. */
  | { kind: "replayFrame"; index: number; viewer: string; events: boolean };

export type HostReply =
  /** The request failed (English, for the logs). */
  | { kind: "error"; message: string }
  | { kind: "catalog"; path: string; cards: number }
  | { kind: "locales"; fr: Record<string, string> }
  | { kind: "validate"; validation: DeckValidation }
  | { kind: "parse"; parsed: ParsedDeck }
  | { kind: "serialize"; text: string }
  | { kind: "link"; link: string }
  | { kind: "decode"; text: string | null }
  | { kind: "autoLands"; main: DeckEntries | null }
  | { kind: "swapError"; error: string | null }
  /** `warning`: replay stopped before the end, or recorded with other rules (engine text, `msg`). */
  | { kind: "replay"; frames: number; players: { id: string; name: string }[]; warning: string | null }
  | {
      kind: "replayFrame";
      view: GameView;
      events: GameEvent[];
      faces: Record<string, CardFace>;
      enrich: Enrichment;
    };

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
  /** A request (`id`: echoed in the reply). */
  | { type: "request"; id: number; request: HostRequest }
  /** Stops the host (closing stdin does too). */
  | { type: "shutdown" };

export type OnlineState = "connecting" | "open" | "closed" | "failed";

/** A line of the game log; `cards`: the cards it names (`defId`, their faces are in the updates' `faces`). */
export interface NativeLogLine {
  text: string;
  kind: LogLine["kind"];
  cards?: string[];
}

/** What the web client derives from an update: log lines in both languages, sound cues, 3D effects. */
export interface Enrichment {
  log: { en: NativeLogLine[]; fr: NativeLogLine[] };
  cues: Cue[];
  fx: Fx3d[];
}

export type HostOut =
  /**
   * First message: the versions the host was built with. `dto`: hash of the C# types generated from this protocol
   * (dtogen, `ProtocolInfo.Hash` in the client): different, the host and the client were built from different commits.
   */
  | { type: "ready"; host: number; protocol: number; rules: number; build: string; dto: string }
  /** A message of the local game (the worker's); `enrich` with an update. */
  | { type: "local"; gen: number; message: FromWorker; enrich?: Enrichment }
  /** A message of the server, unchanged; `enrich` with an update. */
  | { type: "online"; gen: number; message: ServerMessage; enrich?: Enrichment }
  /** Connection state of the online game; `failed`/`closed` carry the reason (English, for the logs). */
  | { type: "online.state"; gen: number; state: OnlineState; reason?: string }
  /** The answer to a request. */
  | { type: "reply"; id: number; reply: HostReply }
  /** A request the host could not read or handle (English, for the logs). */
  | { type: "fault"; message: string };
