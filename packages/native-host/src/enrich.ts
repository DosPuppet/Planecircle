/**
 * What the web client derives from each update, computed here for the native client by the web's own code: the log
 * lines (`describeEvents`, both languages, so that switching language rewrites the log), the sound cues (`soundsFor`)
 * and the 3D effects (`fxFor`). The native client does not port them: one source of truth, and an event this host does
 * not know is ignored here as on the web.
 */
import { soundsFor } from "@mtgx/client/event-sounds";
import { fxFor } from "@mtgx/client/fxmap";
import { describeEvents, type Lang } from "@mtgx/client/i18n";
import type { CardFace, GameEvent, GameView } from "@mtgx/engine";
import type { Enrichment, NativeLogLine } from "./protocol";

/** Enrichment of one stream of updates (a game): the previous view matters (targets that died, taps, new counters). */
export class Enricher {
  private prev: GameView | null = null;

  reset(): void {
    this.prev = null;
  }

  enrich(view: GameView, events: GameEvent[], faces: Record<string, CardFace>): Enrichment {
    const prev = this.prev;
    this.prev = view;
    const lines = (lang: Lang): NativeLogLine[] =>
      describeEvents(events, view, faces, lang, prev).map((l) => ({
        text: l.text,
        kind: l.kind,
        ...(l.cards?.length ? { cards: l.cards.map((c) => c.defId) } : {}),
      }));
    return {
      log: { en: lines("en"), fr: lines("fr") },
      cues: soundsFor(events, view, prev, faces),
      fx: fxFor(events, view, prev, faces),
    };
  }
}
