/**
 * Game against the AI hosted off the interface: the engine, the autopilot and the AI. Shared by the Web Worker
 * (`game.worker.ts`) and the native client's host process (`packages/native-host`), so that both play identically. No
 * dependency on the browser: the caller gives the transport, the clock and the card resolver.
 */
import { aiAgent } from "@mtgx/ai";
import type { DeckEntries } from "@mtgx/cards";
import { TOKEN_SPECS } from "@mtgx/cards/tokens";
import {
  type CardDef,
  createObject,
  createRecordedGame,
  createTokens,
  GameHost,
  type GameRecord,
  type GameState,
  msg,
  RULES_VERSION,
  registerDef,
  registerNameCatalog,
  replayChecked,
  visibleFaces,
} from "@mtgx/engine";
import type { FromWorker, Sandbox, ToWorker } from "../protocol";
import { AI_BUDGET, buildScenario, OPPONENT } from "../scenario";

const HUMAN = "p1";

/** Why a saved game cannot be resumed (player-facing: shown in the resume notice). */
const DIVERGED = msg("the game no longer replays identically");
const DIVERGED_UPDATED = msg("the game no longer replays identically (the engine has been updated since)");

export interface LocalGameOptions {
  /** Sends a message to the interface. */
  post: (m: FromWorker) => void;
  sleep: (ms: number) => Promise<void>;
  /** Development build: the sandbox and the fast mode (AI without pauses) are allowed. */
  dev: boolean;
  /**
   * Resolves a card by name when the `start`/`resume` message carries no definition for it (the native host bundles the
   * card database; the Web Worker receives the definitions of the game's cards instead).
   */
  resolve?: (name: string) => CardDef | undefined;
}

/** Opposing AIs of a game (seats p2, p3…), with their seed derived from the game's. */
function aiAgents(seed: number, opponents: number, level: Parameters<typeof aiAgent>[0] | undefined) {
  return Object.fromEntries(
    Array.from({ length: opponents }, (_, i) => [
      `p${i + 2}`,
      aiAgent(level ?? "medium", { seed: seed + i + 1, budget: AI_BUDGET, players: opponents + 1, fair: true }),
    ]),
  );
}

/** Chosen printing of each card of `buildDeck` (same order); see `deckPrintings` of @mtgx/cards. */
function deckPrintings(entries: DeckEntries): (string | null)[] | undefined {
  if (!entries.some((e) => e[2])) return undefined;
  return entries.flatMap(([n, , key]) => Array.from({ length: n }, () => key ?? null));
}

/** One local game at a time: `start` or `resume` replaces the previous one. */
export class LocalGame {
  private host: GameHost | null = null;
  /** Decisions of the record already sent to the interface (save of the game). */
  private sent = 0;
  /** Definitions received with the "start" message (by name). */
  private defs: Record<string, CardDef> = {};
  /** Tutorial: the opponent waits during an explanation. */
  private paused = false;
  private readonly resumers: (() => void)[] = [];
  private readonly opts: LocalGameOptions;

  constructor(opts: LocalGameOptions) {
    this.opts = opts;
  }

  private readonly gate = () => (this.paused ? new Promise<void>((r) => this.resumers.push(r)) : null);

  private card(name: string): CardDef {
    const d = this.defs[name] ?? this.opts.resolve?.(name);
    if (!d) throw new Error(`Unknown card: ${name}`);
    return d;
  }

  private buildDeck(entries: DeckEntries): CardDef[] {
    return entries.flatMap(([n, name]) => Array.from({ length: n }, () => this.card(name)));
  }

  /** AI pause between two visible actions (ms): none in the fast mode of the interface tests. */
  private aiDelay(fast: boolean | undefined, normal: number): number {
    return fast && this.opts.dev ? 0 : normal;
  }

  /** Sends the interface the decisions recorded since the last send (`header`: at the start of the game). */
  private postProgress(header?: GameRecord): void {
    const rec = this.host?.record;
    if (!rec || (!header && rec.decisions.length <= this.sent)) return;
    this.opts.post({
      type: "saved",
      ...(header ? { header: { ...structuredClone(header), decisions: [], checkpoints: [] } } : {}),
      decisions: rec.decisions.slice(this.sent),
      checkpoints: structuredClone(rec.checkpoints ?? []),
    });
    this.sent = rec.decisions.length;
  }

  private postUpdate(view: Parameters<typeof visibleFaces>[1], events: Parameters<typeof visibleFaces>[2]): void {
    const host = this.host;
    this.opts.post({ type: "update", view, events, faces: host ? visibleFaces(host.state, view, events) : {} });
  }

  /** Puts the sandbox's permanents onto the battlefield, without summoning sickness. */
  private applySandbox(s: GameState, sandbox: Sandbox): void {
    for (const [player, side] of Object.entries(sandbox)) {
      if (!s.players[player]) continue;
      for (const name of side.cards ?? []) {
        const def = this.card(name);
        registerDef(s, def);
        const o = createObject(s, def.id, player, "battlefield");
        o.controlledSince = 0;
        if (def.loyalty) o.counters.loyalty = def.loyalty;
      }
      for (const [zone, names] of [
        ["hand", side.hand],
        ["graveyard", side.graveyard],
      ] as const) {
        for (const name of names ?? []) {
          const def = this.card(name);
          registerDef(s, def);
          createObject(s, def.id, player, zone);
        }
      }
      for (const [n, name] of side.tokens ?? []) {
        const spec = TOKEN_SPECS[name];
        if (!spec) continue;
        for (const id of createTokens(s, player, spec, n)) {
          const o = s.objects[id];
          if (o) o.controlledSince = 0;
        }
      }
    }
    // Counters put by hand (several kinds on one permanent).
    for (const [player, side] of Object.entries(sandbox)) {
      for (const [name, kind, n] of side.counters ?? []) {
        const o = Object.values(s.objects).find(
          (x) => x.zone === "battlefield" && x.controller === player && s.defs[x.defId]?.name === name,
        );
        if (o) o.counters[kind] = (o.counters[kind] ?? 0) + n;
      }
    }
    // Attachments next: the host can belong to another player (Aura on an opponent's creature).
    for (const [player, side] of Object.entries(sandbox)) {
      for (const [name, hostName, hostPlayer] of side.attach ?? []) {
        const def = this.card(name);
        const host = Object.values(s.objects).find(
          (o) =>
            o.zone === "battlefield" &&
            o.controller === (hostPlayer ?? player) &&
            s.defs[o.defId]?.name === hostName &&
            !o.attachedTo,
        );
        if (!host || !s.players[player]) continue;
        registerDef(s, def);
        const o = createObject(s, def.id, player, "battlefield");
        o.controlledSince = 0;
        o.attachedTo = host.id;
        // The Aetherspark: a planeswalker Equipment enters with its loyalty.
        if (def.loyalty) o.counters.loyalty = def.loyalty;
      }
    }
  }

  async handle(m: ToWorker): Promise<void> {
    const { post, sleep } = this.opts;
    switch (m.type) {
      case "names":
        registerNameCatalog(m.catalog);
        return;
      case "start": {
        this.defs = m.defs;
        this.paused = false;
        if (m.scenario) {
          const { state, events, opponent } = buildScenario(
            m.scenario,
            (name) => this.card(name),
            m.seed,
            m.playerName,
            m.aiNames?.[0],
          );
          this.host = new GameHost(
            state,
            {
              agents: { [OPPONENT]: opponent },
              // A beginner must be able to follow each of the opponent's actions.
              aiDelay: this.aiDelay(m.fast, 1400),
              sleep,
              gate: this.gate,
              frames: true,
              onUpdate: (_p, view, evts) => this.postUpdate(view, evts),
            },
            events,
          );
          await this.host.run();
          return;
        }
        // Commander: the first cards of each deck are its commanders.
        const commandersOf = (seat: number) => {
          const n = m.commanders?.[seat] ?? 0;
          return n ? Array.from({ length: n }, (_, k) => k) : undefined;
        };
        // The sideboard, outside the game (North Wind Avatar).
        const sideOf = (side: DeckEntries | undefined) =>
          side?.length ? { sideboard: this.buildDeck(side), sideboardPrintings: deckPrintings(side) } : {};
        const { state, events, record } = createRecordedGame({
          seed: m.seed,
          startingPlayer: m.startingPlayer,
          ...(m.variant ? { variant: m.variant } : {}),
          players: [
            {
              id: HUMAN,
              name: m.playerName,
              deck: this.buildDeck(m.playerDeck),
              printings: deckPrintings(m.playerDeck),
              commanders: commandersOf(0),
              ...sideOf(m.playerSide),
            },
            ...m.aiDecks.map((deck, i) => ({
              id: `p${i + 2}`,
              name: m.aiNames?.[i] ?? (m.aiDecks.length > 1 ? `AI ${i + 1}` : "AI"),
              deck: this.buildDeck(deck),
              printings: deckPrintings(deck),
              commanders: commandersOf(i + 1),
              ...sideOf(m.aiSides?.[i]),
            })),
          ],
        });
        // Sandbox: the starting state is changed by hand, the game cannot be replayed (no record).
        const sandboxed = !!m.sandbox && this.opts.dev;
        if (sandboxed && m.sandbox) this.applySandbox(state, m.sandbox);
        this.sent = 0;
        this.host = new GameHost(
          state,
          {
            agents: aiAgents(m.seed, m.aiDecks.length, m.aiLevel),
            aiDelay: this.aiDelay(m.fast, 900),
            sleep,
            record: sandboxed ? undefined : record,
            // Local save: one fingerprint per decision, checked on resume (0.01 ms each).
            checkpointEvery: 1,
            // Same faces as online: only the cards known to the player (not the opponent's decklist).
            frames: true,
            onUpdate: (_p, view, evts) => {
              this.postUpdate(view, evts);
              this.postProgress();
            },
          },
          events,
        );
        if (!sandboxed) this.postProgress(record);
        await this.host.run();
        return;
      }
      case "resume": {
        this.defs = m.defs;
        this.paused = false;
        const record = structuredClone(m.record);
        let replayed: ReturnType<typeof replayChecked>;
        try {
          replayed = replayChecked(record, (name) => this.card(name));
        } catch (e) {
          post({ type: "resumeFailed", message: e instanceof Error ? e.message : String(e) });
          return;
        }
        if (replayed.divergence) {
          post({ type: "resumeFailed", message: (record.rules ?? 0) !== RULES_VERSION ? DIVERGED_UPDATED : DIVERGED });
          return;
        }
        this.sent = record.decisions.length;
        this.host = new GameHost(
          replayed.state,
          {
            agents: aiAgents(record.seed, record.players.length - 1, m.aiLevel),
            aiDelay: this.aiDelay(m.fast, 900),
            sleep,
            record,
            checkpointEvery: 1,
            frames: true,
            onUpdate: (_p, view, evts) => {
              this.postUpdate(view, evts);
              this.postProgress();
            },
          },
          [],
        );
        await this.host.run();
        return;
      }
      case "decision": {
        if (!this.host) return;
        const error = await this.host.submitHuman(HUMAN, m.decision);
        if (error) post({ type: "error", message: error });
        return;
      }
      case "export": {
        post({ type: "record", record: this.host?.record ? structuredClone(this.host.record) : null });
        return;
      }
      case "pause": {
        this.paused = m.paused;
        if (!this.paused) for (const r of this.resumers.splice(0)) r();
        return;
      }
      case "settings": {
        if (!this.host) return;
        this.host.setSettings(HUMAN, m.settings);
        await this.host.run();
        return;
      }
    }
  }
}
