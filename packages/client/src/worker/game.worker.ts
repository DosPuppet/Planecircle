/**
 * Game against the AI, entirely in the browser: the engine, the autopilot and the AI run here, off the interface
 * thread. The hosting itself is `LocalGame` (shared with the native client's host process).
 */
import { msg } from "@mtgx/engine";
import type { FromWorker, ToWorker } from "../protocol";
import { LocalGame } from "./localGame";

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);

const game = new LocalGame({
  post,
  sleep: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
  dev: import.meta.env.DEV,
});

self.onmessage = (e: MessageEvent<ToWorker>) => {
  // An engine error must not stay silent (promise rejection in the worker): the interface displays it.
  game.handle(e.data).catch((err: unknown) => {
    console.error(err);
    post({ type: "error", message: msg("Engine error: {error}", { error: err instanceof Error ? err.message : String(err) }) });
  });
};
