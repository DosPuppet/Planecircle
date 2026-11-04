import { gunzipSync } from "node:zlib";
import type { Catalog } from "@mtgx/cards/catalog";
import { afterEach, describe, expect, it } from "vitest";
import type { RunningServer } from "../src/index";
import { server } from "./helpers";

let srv: RunningServer | null = null;
afterEach(async () => {
  await srv?.close();
  srv = null;
});

describe("native client: card catalog of the server", () => {
  it("serves the catalog compressed, with an ETag", async () => {
    srv = await server({}, {});
    const url = `http://127.0.0.1:${srv.port}/native/catalog.json`;
    const res = await fetch(url, { headers: { "Accept-Encoding": "gzip" } });
    expect(res.status).toBe(200);
    const etag = res.headers.get("etag");
    expect(etag).toMatch(/^"\d+-/);
    // fetch decompresses by itself: the body is the JSON.
    const catalog = (await res.json()) as Catalog;
    expect(catalog.version).toBe(1);
    expect(catalog.cards.length).toBeGreaterThan(5000);
    const forest = catalog.cards.find((c) => c.name === "Forest");
    expect(forest?.legal.standard).toBe(true);
    expect(forest?.fr?.name).toBe("Forêt"); // i18n-ignore: the French name of a card
    expect(catalog.decks.some((d) => d.id === "welcome-green")).toBe(true);
    expect(catalog.names.cards.length).toBeGreaterThan(5000);

    const again = await fetch(url, { headers: { "If-None-Match": etag ?? "" } });
    expect(again.status).toBe(304);
  }, 60_000);

  it("is smaller compressed", async () => {
    srv = await server({}, {});
    const { request } = await import("node:http");
    const raw = await new Promise<Buffer>((ok, ko) => {
      const req = request(
        { host: "127.0.0.1", port: srv?.port, path: "/native/catalog.json", headers: { "Accept-Encoding": "gzip" } },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => ok(Buffer.concat(chunks)));
        },
      );
      req.on("error", ko);
      req.end();
    });
    const json = gunzipSync(raw);
    expect(raw.length).toBeLessThan(json.length / 3);
  }, 60_000);
});
