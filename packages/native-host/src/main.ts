/**
 * Host process of the native client: reads `HostIn` lines on stdin, writes `HostOut` lines on stdout (see
 * `protocol.ts`). Exits when stdin closes, so that it never outlives the game.
 *
 * Built into a single file by `tools/build-native-host.ts`; run as `node host.cjs [--dev]` (`--dev`: sandbox and fast
 * mode allowed, as in the web client's development build).
 */
import { createInterface } from "node:readline";
import { nameCatalog } from "@mtgx/cards";
import { msg, RULES_VERSION, registerNameCatalog } from "@mtgx/engine";
import { PROTOCOL_VERSION } from "@mtgx/server/protocol";
import { LocalHost } from "./local";
import { OnlineHost } from "./online";
import { HOST_PROTOCOL, type HostIn, type HostOut, type HostReply } from "./protocol";
import { answerAsync } from "./requests";

declare const MTGX_BUILD: string | undefined;
declare const MTGX_DTO_HASH: string | undefined;
const build = typeof MTGX_BUILD === "string" ? MTGX_BUILD : "dev";
/** Hash of the C# protocol types (set by `tools/build-native-host.ts`; "dev" under tsx). */
const dto = typeof MTGX_DTO_HASH === "string" ? MTGX_DTO_HASH : "dev";

// stdout carries the protocol only: anything printed goes to stderr (the client keeps it in its log).
console.log = console.error;
console.info = console.error;

function send(m: HostOut): void {
  process.stdout.write(`${JSON.stringify(m)}\n`);
}

const dev = process.argv.includes("--dev");
// "Choose a card name": every name of the catalog is accepted.
registerNameCatalog(nameCatalog());

let gen = 0;
const local = new LocalHost(send, dev);
const online = new OnlineHost(send, { protocol: PROTOCOL_VERSION, rules: RULES_VERSION, build });

async function handle(m: HostIn): Promise<void> {
  switch (m.type) {
    case "start":
    case "resume":
      online.close();
      gen++;
      await local.begin(gen, m);
      return;
    case "decision":
    case "settings":
    case "export":
    case "pause":
      await local.handle(m);
      return;
    case "online.connect":
      gen++;
      online.connect(gen, m.url);
      return;
    case "online.send":
      online.send(m.message);
      return;
    case "online.close":
      online.close();
      return;
    case "request": {
      // Answered even when it fails: the client waits for its id.
      let reply: HostReply;
      try {
        reply = await answerAsync(m.request);
      } catch (e) {
        reply = { kind: "error", message: e instanceof Error ? e.message : String(e) };
      }
      send({ type: "reply", id: m.id, reply });
      return;
    }
    case "shutdown":
      process.exit(0);
      return;
    default:
      // A client newer than this host: reported, not fatal.
      send({ type: "fault", message: `Unknown message: ${JSON.stringify(m).slice(0, 200)}` });
  }
}

send({ type: "ready", host: HOST_PROTOCOL, protocol: PROTOCOL_VERSION, rules: RULES_VERSION, build, dto });

const lines = createInterface({ input: process.stdin, crlfDelay: Number.POSITIVE_INFINITY });
lines.on("line", (line) => {
  const text = line.trim();
  if (!text) return;
  let m: HostIn;
  try {
    m = JSON.parse(text) as HostIn;
  } catch {
    send({ type: "fault", message: `Unreadable line: ${text.slice(0, 200)}` });
    return;
  }
  handle(m).catch((err: unknown) => {
    console.error(err);
    // The same message as the web worker's: the interface displays it.
    const error = err instanceof Error ? err.message : String(err);
    send({ type: "local", gen, message: { type: "error", message: msg("Engine error: {error}", { error }) } });
  });
});
lines.on("close", () => process.exit(0));
