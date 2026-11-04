import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deckById } from "@mtgx/cards";
import type { Catalog } from "@mtgx/cards/catalog";
import type { Decision, GameRecord, GameView } from "@mtgx/engine";
import { describe, expect, it } from "vitest";
import { LocalHost } from "../src/local";
import type { Enrichment, HostOut, HostReply } from "../src/protocol";
import { answerAsync } from "../src/requests";

const GREEN = deckById("welcome-green");
const RED = deckById("welcome-red");

async function ask<K extends HostReply["kind"]>(request: Parameters<typeof answerAsync>[0], kind: K) {
  const reply = await answerAsync(request);
  if (reply.kind !== kind) throw new Error(`expected ${kind}, got ${JSON.stringify(reply).slice(0, 300)}`);
  return reply as Extract<HostReply, { kind: K }>;
}

/** Plays a game to the end (passive player); returns every message and the record. */
async function playGame(): Promise<{ out: HostOut[]; record: GameRecord | null }> {
  const out: HostOut[] = [];
  let finish: () => void = () => {};
  const over = new Promise<void>((r) => {
    finish = r;
  });
  let record: GameRecord | null = null;
  const host: LocalHost = new LocalHost((m) => {
    out.push(m);
    if (m.type !== "local") return;
    if (m.message.type === "record") {
      record = m.message.record;
      finish();
      return;
    }
    if (m.message.type !== "update") return;
    const view: GameView = m.message.view;
    if (view.over) {
      void host.handle({ type: "export" });
      return;
    }
    const p = view.pending;
    if (!p || p.player !== view.viewer) return;
    const d: Decision =
      p.kind === "mulligan"
        ? { type: "keep" }
        : p.kind === "choice"
          ? { type: "choose", values: p.request?.suggested ?? [] }
          : p.kind === "declareAttackers"
            ? { type: "declareAttackers", attackers: (p.forced ?? []).map((f) => ({ id: f.id, defender: f.defender })) }
            : p.kind === "declareBlockers"
              ? { type: "declareBlockers", blocks: [] }
              : p.kind === "bottomCards" || p.kind === "discard"
                ? { type: p.kind === "discard" ? "discard" : "bottom", cards: view.hand.slice(0, p.count).map((o) => o.id) }
                : { type: "pass" };
    void host.handle({ type: "decision", decision: d });
  }, true);
  await host.begin(1, {
    type: "start",
    seed: 5,
    playerName: "You",
    aiNames: ["AI"],
    playerDeck: GREEN.main,
    aiDecks: [RED.main],
    aiLevel: "beginner",
    fast: true,
  });
  await over;
  return { out, record };
}

describe("native host: enrichment", () => {
  it("adds the log (both languages), the sound cues and the 3D effects to each update", async () => {
    const { out } = await playGame();
    const enriched = out.flatMap((m) => (m.type === "local" && m.enrich ? [m.enrich] : [])) as Enrichment[];
    const updates = out.filter((m) => m.type === "local" && m.message.type === "update");
    expect(enriched.length).toBe(updates.length);
    const en = enriched.flatMap((e) => e.log.en);
    const fr = enriched.flatMap((e) => e.log.fr);
    expect(en.length).toBeGreaterThan(10);
    expect(fr.length).toBe(en.length);
    expect(fr.some((l) => /Vous|vous/.test(l.text))).toBe(true); // i18n-ignore: checks the French log
    expect(en.some((l) => l.kind === "turn")).toBe(true);
    expect(enriched.some((e) => e.cues.some((c) => c.key === "land"))).toBe(true);
    expect(enriched.some((e) => e.fx.some((f) => f.kind === "dust"))).toBe(true);
  }, 60_000);
});

describe("native host: requests", () => {
  it("validates, writes, reads and shares a deck as the web client does", async () => {
    const valid = await ask({ kind: "validate", deck: { main: GREEN.main } }, "validate");
    expect(valid.validation.legal).toBe(true);
    expect(valid.validation.welcome).toBe(true);
    const text = (await ask({ kind: "serialize", deck: { main: GREEN.main, sideboard: [] } }, "serialize")).text;
    const parsed = (await ask({ kind: "parse", text }, "parse")).parsed;
    expect(parsed.main.reduce((n, [c]) => n + c, 0)).toBe(40);
    expect(parsed.issues).toEqual([]);
    const fr = await ask({ kind: "parse", text: "4 Forêt\n" }, "parse"); // i18n-ignore: a French decklist is read
    expect(fr.parsed.main).toEqual([[4, "Forest"]]);

    const { link } = await ask({ kind: "link", deck: { name: "Vert", main: GREEN.main }, origin: "https://example.org" }, "link");
    expect(link).toMatch(/^https:\/\/example\.org\/#deck=1\./);
    const decoded = await ask({ kind: "decode", link }, "decode");
    expect(decoded.text).toContain("Name Vert");
    expect((await ask({ kind: "decode", link: "https://example.org/" }, "decode")).text).toBeNull();
  });

  it("completes basic lands and checks a sideboard swap", async () => {
    const spells = GREEN.main.filter(([, name]) => name !== "Forest");
    const lands = await ask({ kind: "autoLands", main: spells, size: 40 }, "autoLands");
    expect(lands.main?.reduce((n, [c]) => n + c, 0)).toBe(40);
    const deck = deckById("meta-dimir-midrange");
    const ok = await ask({ kind: "swapError", original: deck, next: deck }, "swapError");
    expect(ok.error).toBeNull();
    const bad = await ask(
      { kind: "swapError", original: deck, next: { main: deck.main.slice(1), sideboard: deck.sideboard } },
      "swapError",
    );
    expect(bad.error).not.toBeNull();
  });

  it("writes the card catalog", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mtgx-catalog-"));
    try {
      const path = join(dir, "catalog.json");
      const reply = await ask({ kind: "catalog", path }, "catalog");
      const catalog = JSON.parse(readFileSync(path, "utf8")) as Catalog;
      expect(catalog.cards.length).toBe(reply.cards);
      expect(catalog.cards.find((c) => c.name === "Llanowar Elves")?.manaValue).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("replays a recorded game frame by frame, with its log", async () => {
    const { record } = await playGame();
    expect(record).not.toBeNull();
    const opened = await ask({ kind: "replay", record: record as GameRecord }, "replay");
    expect(opened.frames).toBeGreaterThan(10);
    expect(opened.warning).toBeNull();
    expect(opened.players.map((p) => p.id)).toEqual(["p1", "p2"]);
    const first = await ask({ kind: "replayFrame", index: 1, viewer: "p1", events: true }, "replayFrame");
    expect(first.view.pending).toBeNull();
    const last = await ask({ kind: "replayFrame", index: opened.frames - 1, viewer: "p2", events: true }, "replayFrame");
    expect(last.view.over).toBe(true);
    expect(last.view.viewer).toBe("p2");
  }, 60_000);
});
