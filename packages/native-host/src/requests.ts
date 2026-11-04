/**
 * Requests of the native client that apply the rules without a game: deck validation, decklist text, share links,
 * basic lands, sideboard swaps, the card catalog, replays. The rules stay in one place: the native client asks, the
 * host answers with the same functions as the web client.
 */
import { writeFileSync } from "node:fs";
import { CARDS, CardIndex, card, parseDeckList, serializeDeckList, sideboardSwapError, validateDeck } from "@mtgx/cards";
import { buildCatalog } from "@mtgx/cards/catalog";
import { findPrinting } from "@mtgx/cards/printings";
import { withBasicLands } from "@mtgx/client/auto-lands";
import { deckLink, decodeDeck, sharedDeckData } from "@mtgx/client/deck-share";
import { frenchCatalog } from "@mtgx/client/translate";
import {
  type CardFace,
  filterEvents,
  type GameEvent,
  type GameRecord,
  type GameState,
  type GameView,
  msg,
  projectView,
  RULES_VERSION,
  replayChecked,
  visibleFaces,
} from "@mtgx/engine";
import { Enricher } from "./enrich";
import type { HostReply, HostRequest } from "./protocol";

let index: CardIndex | null = null;

/** A recorded game opened for viewing: every state computed up front (as the web's `ReplaySession`). */
class Replay {
  readonly states: GameState[] = [];
  readonly events: GameEvent[][] = [];
  readonly warning: string | null;
  private readonly enricher = new Enricher();
  private last = -1;

  constructor(readonly record: GameRecord) {
    const { divergence } = replayChecked(record, card, (state, events) => {
      this.states.push(state);
      this.events.push(events);
    });
    const other = (record.rules ?? 0) !== RULES_VERSION;
    const at = { index: divergence?.index ?? 0, total: record.decisions.length };
    this.warning = divergence
      ? other
        ? msg("Replay stopped at decision {index} of {total} (game recorded with an earlier version of the rules).", at)
        : msg("Replay stopped at decision {index} of {total}.", at)
      : other
        ? msg("Game recorded with another version of the rules ({rules}, engine: {engine}).", {
            rules: record.rules ?? 0,
            engine: RULES_VERSION,
          })
        : null;
  }

  frame(i: number, viewer: string, withEvents: boolean) {
    const state = this.states[i];
    if (!state) throw new Error(`No frame ${i}`);
    const events = withEvents ? filterEvents(this.events[i] ?? [], viewer) : [];
    const view: GameView = { ...projectView(state, viewer), pending: null };
    const faces: Record<string, CardFace> = visibleFaces(state, view, events);
    // Stepping forward one frame: the log continues; a jump starts it over.
    if (i !== this.last + 1) this.enricher.reset();
    this.last = i;
    return { view, events, faces, enrich: this.enricher.enrich(view, events, faces) };
  }
}

let replay: Replay | null = null;

export function answer(r: HostRequest): HostReply {
  switch (r.kind) {
    case "catalog": {
      const catalog = buildCatalog();
      writeFileSync(r.path, JSON.stringify(catalog));
      return { kind: "catalog", path: r.path, cards: catalog.cards.length };
    }
    case "locales":
      return { kind: "locales", fr: { ...frenchCatalog() } };
    case "validate":
      return { kind: "validate", validation: validateDeck(r.deck, CARDS, r.format) };
    case "parse":
      index ??= new CardIndex(CARDS);
      return { kind: "parse", parsed: parseDeckList(r.text, index, findPrinting) };
    case "serialize":
      return { kind: "serialize", text: serializeDeckList(r.deck, CARDS, { format: r.format, lang: r.lang }) };
    case "autoLands":
      return { kind: "autoLands", main: withBasicLands(r.main, r.size, r.identity) };
    case "swapError":
      return { kind: "swapError", error: sideboardSwapError(r.original, r.next, CARDS, r.format) };
    case "replay": {
      replay = new Replay(r.record);
      const players = r.record.players.map((p) => ({ id: p.id, name: p.name }));
      return { kind: "replay", frames: replay.states.length, players, warning: replay.warning };
    }
    case "replayFrame": {
      if (!replay) return { kind: "error", message: "No replay open." };
      return { kind: "replayFrame", ...replay.frame(r.index, r.viewer, r.events) };
    }
    case "link":
    case "decode":
      throw new Error("asynchronous request");
  }
}

/** The requests that need a promise (compression streams). */
export async function answerAsync(r: HostRequest): Promise<HostReply> {
  if (r.kind === "link") return { kind: "link", link: await deckLink({ ...r.deck, name: r.deck.name ?? "" }, r.origin) };
  if (r.kind === "decode") {
    const data = sharedDeckData(r.link);
    return { kind: "decode", text: data ? await decodeDeck(data) : null };
  }
  return answer(r);
}
