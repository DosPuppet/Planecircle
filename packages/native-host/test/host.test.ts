import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { deckById } from "@mtgx/cards";
import type { Decision, GameView } from "@mtgx/engine";
import { MIN_NATIVE_RULES, type RunningServer, startServer } from "@mtgx/server";
import { PROTOCOL_VERSION } from "@mtgx/server/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { LocalHost } from "../src/local";
import { OnlineHost } from "../src/online";
import type { HostOut } from "../src/protocol";

const GREEN = deckById("welcome-green").main;
const RED = deckById("welcome-red").main;

/** A passive player: keeps, plays a land when it can, never attacks or blocks, takes the suggested answer. */
function passive(view: GameView): Decision | null {
  const p = view.pending;
  if (!p || p.player !== view.viewer) return null;
  switch (p.kind) {
    case "mulligan":
      return { type: "keep" };
    case "bottomCards":
      return { type: "bottom", cards: view.hand.slice(0, p.count).map((o) => o.id) };
    case "discard":
      return { type: "discard", cards: view.hand.slice(0, p.count).map((o) => o.id) };
    case "declareAttackers":
      return { type: "declareAttackers", attackers: (p.forced ?? []).map((f) => ({ id: f.id, defender: f.defender })) };
    case "declareBlockers":
      return { type: "declareBlockers", blocks: [] };
    case "choice":
      return { type: "choose", values: p.request?.suggested ?? [] };
    case "priority": {
      const land = p.actions?.find((a) => a.type === "playLand" && !a.choose);
      return land?.type === "playLand" ? { type: "playLand", card: land.card } : { type: "pass" };
    }
  }
}

describe("native host: local games", () => {
  it("plays a game against the AI to the end, every message tagged with its generation", async () => {
    const out: HostOut[] = [];
    let over: () => void = () => {};
    const done = new Promise<void>((r) => {
      over = r;
    });
    const host: LocalHost = new LocalHost((m) => {
      out.push(m);
      if (m.type !== "local" || m.message.type !== "update") return;
      const view = m.message.view;
      if (view.over) return over();
      const d = passive(view);
      if (d) void host.handle({ type: "decision", decision: d });
    }, true);
    await host.begin(7, {
      type: "start",
      seed: 42,
      playerName: "You",
      aiNames: ["AI"],
      playerDeck: GREEN,
      aiDecks: [RED],
      aiLevel: "beginner",
      fast: true,
    });
    await done;
    expect(out.every((m) => m.type === "local" && m.gen === 7)).toBe(true);
    const messages = out.flatMap((m) => (m.type === "local" ? [m.message] : []));
    expect(messages.filter((m) => m.type === "error")).toEqual([]);
    // The game is saved as it goes (resume after a restart), as in the web worker.
    expect(messages.some((m) => m.type === "saved" && m.header)).toBe(true);
  }, 60_000);
});

describe("native host: online games", () => {
  let srv: RunningServer | null = null;
  afterEach(async () => {
    await srv?.close();
    srv = null;
  });

  it("relays the server's messages and stamps its own version on create (client: native)", async () => {
    srv = await startServer({ port: 0, host: "127.0.0.1", aiWorkers: 0, config: { maxHeapMb: 0, maxRssMb: 0 } });
    const out: HostOut[] = [];
    let room: () => void = () => {};
    const created = new Promise<void>((r) => {
      room = r;
    });
    // A native build at the rules floor: accepted on the protocol.
    const online = new OnlineHost(
      (m) => {
        out.push(m);
        if (m.type === "online" && (m.message.type === "room" || m.message.type === "error")) room();
      },
      { protocol: PROTOCOL_VERSION, rules: MIN_NATIVE_RULES, build: "test" },
    );
    online.connect(3, `ws://127.0.0.1:${srv.port}/ws`);
    // Sent before the socket opens: kept, then sent.
    online.send({ type: "create", name: "Native", deck: GREEN });
    await created;
    online.close();
    const states = out.flatMap((m) => (m.type === "online.state" ? [m.state] : []));
    expect(states).toEqual(["connecting", "open"]);
    const reply = out.find((m) => m.type === "online");
    expect(reply?.type === "online" && reply.gen).toBe(3);
    expect(reply?.type === "online" && reply.message.type).toBe("room");
  });

  it("reports a server that refuses the connection, once", async () => {
    // Not a Planecircle server: the WebSocket upgrade gets a 404.
    const http = createServer((_req, res) => res.writeHead(404).end());
    await new Promise<void>((r) => http.listen(0, "127.0.0.1", r));
    const { port } = http.address() as AddressInfo;
    const out: HostOut[] = [];
    let failed: () => void = () => {};
    const done = new Promise<void>((r) => {
      failed = r;
    });
    const online = new OnlineHost(
      (m) => {
        out.push(m);
        if (m.type === "online.state" && m.state === "failed") failed();
      },
      { protocol: 0, rules: 0, build: "test" },
    );
    online.connect(1, `ws://127.0.0.1:${port}/ws`);
    await done;
    await new Promise<void>((r) => http.close(() => r()));
    const states = out.flatMap((m) => (m.type === "online.state" ? [m] : []));
    expect(states.map((s) => s.state)).toEqual(["connecting", "failed"]);
    expect(states[1]?.reason).toContain("404");
  });
});
