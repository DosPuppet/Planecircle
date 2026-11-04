/**
 * Games against the AI in the host process: one `LocalGame` (the web worker's hosting) per generation. A game left
 * behind by a new `start` stops by itself at its next human decision; its last messages carry its old generation and
 * are dropped by the client. Each update is enriched (log, sounds, 3D effects) as the web client would.
 */
import { CARDS } from "@mtgx/cards";
import { LocalGame } from "@mtgx/client/local-game";
import { Enricher } from "./enrich";
import type { HostIn, HostOut, HostResume, HostStart } from "./protocol";

type GameMessage = Extract<HostIn, { type: "decision" | "settings" | "export" | "pause" }>;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class LocalHost {
  private game: LocalGame | null = null;

  constructor(
    private readonly send: (m: HostOut) => void,
    private readonly dev: boolean,
  ) {}

  /** Starts or resumes a game (generation `gen`); resolves when the game waits for the player. */
  async begin(gen: number, m: HostStart | HostResume): Promise<void> {
    const enricher = new Enricher();
    const game = new LocalGame({
      post: (message) =>
        this.send(
          message.type === "update"
            ? { type: "local", gen, message, enrich: enricher.enrich(message.view, message.events, message.faces) }
            : { type: "local", gen, message },
        ),
      sleep,
      dev: this.dev,
      resolve: (name) => CARDS[name],
    });
    this.game = game;
    await game.handle({ ...m, defs: {} });
  }

  async handle(m: GameMessage): Promise<void> {
    await this.game?.handle(m);
  }
}
