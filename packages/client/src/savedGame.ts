/**
 * Save of the local game in progress (against the AI), to resume it exactly where it was when the page is reopened:
 * the game record (seed, decks, decisions) is enough, the engine being deterministic; the worker replays it and then
 * takes over. The tutorial and the sandbox are not recorded, hence not saved.
 */
import type { AiLevel } from "@mtgx/ai";
import type { DeckEntries } from "@mtgx/cards";
import { type Format, type GameRecord, isGameRecord } from "@mtgx/engine";
import type { LogLine } from "./i18n";

/** BO3 match against the AI in progress (same shape as the store's `LocalMatch`). */
export interface SavedMatch {
  bestOf: 3;
  wins: Record<string, number>;
  game: number;
  winner: string | null;
  deck: { main: DeckEntries; sideboard: DeckEntries };
  original: { main: DeckEntries; sideboard: DeckEntries };
  aiDeck: DeckEntries;
  aiLevel?: AiLevel;
  format?: Format;
}

/** A deck of a game against the AI: main deck, sideboard (outside the game) and commander(s). */
export interface LocalSeatDeck {
  main: DeckEntries;
  sideboard?: DeckEntries;
  commander?: DeckEntries;
}

/**
 * A game against the AI as it was started: "Rematch" starts it again (a new match for a BO3), "Change the deck" with
 * another deck of the player against the same opponents.
 */
export interface LocalSetup {
  player: LocalSeatDeck;
  ai: LocalSeatDeck[];
  aiLevel?: AiLevel;
  /** Format of the game: the decks the player can change to (Commander: a game with commanders). */
  format: Format;
  /** A best-of-three match (duel). */
  bestOf?: 3;
}

export interface SavedLocalGame {
  version: 1;
  record: GameRecord;
  aiLevel?: AiLevel;
  /** BO3 match at the start of the current game (the resumed game counts when it ends), if there is one. */
  match: SavedMatch | null;
  /** How the game (or the match) was started, for a rematch after a resume (absent in older saves). */
  setup?: LocalSetup;
  /** Game log at the time of the save. */
  log?: LogLine[];
  savedAt: string;
}

const KEY = "planecircle.localGame";

export function loadSavedGame(): SavedLocalGame | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<SavedLocalGame> | null;
    if (raw?.version !== 1 || !isGameRecord(raw.record)) return null;
    return {
      version: 1,
      record: raw.record,
      aiLevel: raw.aiLevel,
      match: raw.match ?? null,
      ...(isSetup(raw.setup) ? { setup: raw.setup } : {}),
      log: Array.isArray(raw.log) ? raw.log : [],
      savedAt: raw.savedAt ?? "",
    };
  } catch {
    return null;
  }
}

function isSetup(x: unknown): x is LocalSetup {
  const s = x as Partial<LocalSetup> | null | undefined;
  return (
    !!s &&
    Array.isArray(s.player?.main) &&
    Array.isArray(s.ai) &&
    s.ai.every((a) => Array.isArray(a?.main)) &&
    typeof s.format === "string"
  );
}

export function storeSavedGame(game: SavedLocalGame): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(game));
  } catch {
    // storage full or unavailable: the game cannot be resumed
  }
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage unavailable
  }
}

/**
 * Record kept up to date from the worker's messages (`saved`): the header once, then the new decisions. Writes are
 * grouped (at most one every `delayMs`), and `flush` writes at once (page closed).
 */
export class SaveWriter {
  private record: GameRecord | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly meta: () => Omit<SavedLocalGame, "version" | "record" | "savedAt">,
    private readonly write: (g: SavedLocalGame) => void = storeSavedGame,
    private readonly delayMs = 400,
  ) {}

  /** Resume: the replayed record becomes the starting point. */
  start(record: GameRecord): void {
    this.record = structuredClone(record);
  }

  apply(msg: { header?: GameRecord; decisions: GameRecord["decisions"]; checkpoints: [number, string][] }): void {
    if (msg.header) this.record = { ...structuredClone(msg.header), decisions: [], checkpoints: [] };
    if (!this.record) return;
    this.record.decisions.push(...msg.decisions);
    this.record.checkpoints = msg.checkpoints;
    if (!this.timer) this.timer = setTimeout(() => this.flush(), this.delayMs);
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.record) this.write({ version: 1, record: this.record, ...this.meta(), savedAt: new Date().toISOString() });
  }

  /** Save abandoned (game left): no more writes. */
  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.record = null;
  }
}
