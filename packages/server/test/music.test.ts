/** Music of the 3D arenas (/music/, tools/music.ts): only files of the prepared folder, cache headers, byte ranges. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { byteRange, type RunningServer, startServer } from "../src/index";

let srv: RunningServer;
let none: RunningServer;
let dir = "";
let base = "";
const TRACK = Uint8Array.from({ length: 100 }, (_, i) => i);

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "mtgx-music-"));
  const music = join(dir, "music");
  mkdirSync(music);
  writeFileSync(join(music, "manifest.json"), JSON.stringify({ version: 1, tracks: { tavern: "tavern.0123abcd.mp3" } }));
  writeFileSync(join(music, "tavern.0123abcd.mp3"), TRACK);
  writeFileSync(join(dir, "secret.json"), "{}");
  srv = await startServer({ port: 0, host: "127.0.0.1", musicDir: music });
  none = await startServer({ port: 0, host: "127.0.0.1", musicDir: join(dir, "absent") });
  base = `http://127.0.0.1:${srv.port}`;
});
afterAll(async () => {
  await srv.close();
  await none.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("music of the 3D arenas", () => {
  it("serves the manifest (never cached) and the hashed tracks (a year), whole or by a byte range", async () => {
    const m = await fetch(`${base}/music/manifest.json`);
    expect([m.status, m.headers.get("cache-control")]).toEqual([200, "no-cache"]);
    expect((await m.json()).tracks.tavern).toBe("tavern.0123abcd.mp3");
    const whole = await fetch(`${base}/music/tavern.0123abcd.mp3`);
    expect([whole.status, whole.headers.get("content-type"), whole.headers.get("accept-ranges")]).toEqual([
      200,
      "audio/mpeg",
      "bytes",
    ]);
    expect(whole.headers.get("cache-control")).toContain("immutable");
    expect(new Uint8Array(await whole.arrayBuffer())).toEqual(TRACK);
    const part = await fetch(`${base}/music/tavern.0123abcd.mp3`, { headers: { Range: "bytes=10-19" } });
    expect([part.status, part.headers.get("content-range"), part.headers.get("content-length")]).toEqual([
      206,
      "bytes 10-19/100",
      "10",
    ]);
    expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    const tail = await fetch(`${base}/music/tavern.0123abcd.mp3`, { headers: { Range: "bytes=-5" } });
    expect([...new Uint8Array(await tail.arrayBuffer())]).toEqual([95, 96, 97, 98, 99]);
    const out = await fetch(`${base}/music/tavern.0123abcd.mp3`, { headers: { Range: "bytes=200-" } });
    expect([out.status, out.headers.get("content-range")]).toEqual([416, "bytes */100"]);
  });

  it("reads the byte ranges a media player asks for", () => {
    expect(byteRange(undefined, 100)).toBeNull();
    expect(byteRange("bytes=0-", 100)).toEqual({ start: 0, end: 99 });
    expect(byteRange("bytes=90-200", 100)).toEqual({ start: 90, end: 99 });
    expect(byteRange("bytes=-500", 100)).toEqual({ start: 0, end: 99 });
    expect(byteRange("bytes=0-1,5-6", 100)).toBeNull();
    expect(byteRange("bytes=-", 100)).toBeNull();
    expect(byteRange("bytes=5-2", 100)).toBe("invalid");
    expect(byteRange("bytes=-0", 100)).toBe("invalid");
  });

  it("refuses anything that is not a file of the folder", async () => {
    for (const path of [
      "/music/absent.0123abcd.mp3",
      "/music/../secret.json",
      "/music/%2e%2e/secret.json",
      "/music/a/tavern.0123abcd.mp3",
      "/music/tavern.0123abcd.wav",
      "/music/",
    ])
      expect((await fetch(`${base}${path}`)).status, path).toBe(404);
    expect((await fetch(`${base}/music/manifest.json`, { method: "POST" })).status).toBe(405);
  });

  it("without a prepared folder: an empty manifest, no error (the arenas play no music)", async () => {
    const m = await fetch(`http://127.0.0.1:${none.port}/music/manifest.json`);
    expect(m.status).toBe(200);
    expect(await m.json()).toEqual({ version: 0, tracks: {} });
  });
});
