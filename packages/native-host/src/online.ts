/**
 * Online games of the native client: the host holds the WebSocket to the Planecircle server and relays the protocol
 * unchanged (`packages/server/src/protocol.ts`), except the `version` of `create`, `join` and `rejoin`, which it sets
 * itself: the server checks a native client on the protocol only (its rules run on the server).
 *
 * The `ws` package sends no `Origin` header, which the server accepts from a non-browser client.
 */
import type { ClientMessage, ClientVersion, ServerMessage } from "@mtgx/server/protocol";
import WebSocket from "ws";
import { Enricher } from "./enrich";
import type { HostOut } from "./protocol";

export class OnlineHost {
  private socket: WebSocket | null = null;
  /** Messages sent before the connection opened. */
  private outbox: string[] = [];

  constructor(
    private readonly out: (m: HostOut) => void,
    private readonly versions: { protocol: number; rules: number; build: string },
  ) {}

  connect(gen: number, url: string): void {
    this.close();
    this.out({ type: "online.state", gen, state: "connecting" });
    let socket: WebSocket;
    try {
      socket = new WebSocket(url, { handshakeTimeout: 15_000, maxPayload: 64 * 1024 * 1024 });
    } catch (e) {
      this.out({ type: "online.state", gen, state: "failed", reason: e instanceof Error ? e.message : String(e) });
      return;
    }
    this.socket = socket;
    // One log per connection: a reconnection receives the whole view again, with no events.
    const enricher = new Enricher();
    let opened = false;
    socket.on("open", () => {
      opened = true;
      this.out({ type: "online.state", gen, state: "open" });
      for (const data of this.outbox.splice(0)) socket.send(data);
    });
    socket.on("message", (data, isBinary) => {
      if (isBinary || this.socket !== socket) return;
      let message: ServerMessage;
      try {
        message = JSON.parse(data.toString()) as ServerMessage;
      } catch {
        return;
      }
      this.out(
        message.type === "update"
          ? { type: "online", gen, message, enrich: enricher.enrich(message.view, message.events, message.faces) }
          : { type: "online", gen, message },
      );
    });
    // An error is always followed by "close", which reports it (once).
    let error = "";
    socket.on("error", (e) => {
      error = e.message;
    });
    socket.on("close", (code, reason) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.outbox = [];
      const why = [error, `${code} ${reason.toString()}`.trim()].filter(Boolean).join("; ");
      this.out({ type: "online.state", gen, state: opened ? "closed" : "failed", reason: why });
    });
  }

  send(message: ClientMessage): void {
    const socket = this.socket;
    if (!socket) return;
    const version: ClientVersion = {
      protocol: this.versions.protocol,
      rules: this.versions.rules,
      client: "native",
      build: this.versions.build,
    };
    const m =
      message.type === "create" || message.type === "join" || message.type === "rejoin" ? { ...message, version } : message;
    const data = JSON.stringify(m);
    if (socket.readyState === WebSocket.OPEN) socket.send(data);
    else if (socket.readyState === WebSocket.CONNECTING) this.outbox.push(data);
  }

  close(): void {
    const socket = this.socket;
    this.socket = null;
    this.outbox = [];
    socket?.close(1000);
  }
}
