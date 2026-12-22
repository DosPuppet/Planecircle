/** 3D board (PLAN-W W5, PLAN-X): the arenas' assets are pinned, each arena is a diorama that uses all of its own. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { roomOn } from "../../src/board3d/camera";
import { DIORAMA_ROOM, DIORAMAS } from "../../src/board3d/diorama";

interface SourceArena {
  diorama: string;
  hdri: { md5: string };
  materials: { slot: string; tile: number; maps: string[]; md5: string }[];
  models: { id: string; md5: string }[];
}
const { arenas } = JSON.parse(readFileSync(new URL("../../../../tools/arena-assets.json", import.meta.url), "utf8")) as {
  arenas: Record<string, SourceArena>;
};

describe("arenas of the 3D board", () => {
  it("each is a diorama of its own name, its CC0 assets pinned", () => {
    expect(Object.keys(arenas).sort()).toEqual(["neon", "shrine", "tavern"]);
    for (const [id, a] of Object.entries(arenas)) {
      expect(a.diorama).toBe(id);
      expect(DIORAMAS[id], id).toBeTypeOf("function");
      expect(DIORAMA_ROOM[id]?.side, id).toBeGreaterThan(0);
      for (const m of [a.hdri, ...a.materials, ...a.models])
        expect(m.md5, `${id}: ${JSON.stringify(m)}`).toMatch(/^[a-f0-9]{32}$/);
      for (const m of a.materials) expect(m.tile, `${id}: ${m.slot}`).toBeGreaterThan(0);
    }
  });

  it("each uses every material and model it downloads, and asks for no other", () => {
    for (const [id, a] of Object.entries(arenas)) {
      const dir = new URL(`../../src/board3d/${id}/`, import.meta.url);
      const source = readdirSync(dir)
        .map((f) => readFileSync(new URL(f, dir), "utf8"))
        .join("\n");
      const asked = new Set([...source.matchAll(/materials\.([a-z]+)\b(?!\()/g)].map((m) => m[1]));
      expect([...asked].sort(), id).toEqual(a.materials.map((m) => m.slot).sort());
      for (const m of a.models) expect(source, `${id}: ${m.id}`).toContain(`"${m.id}"`);
    }
  });

  it("keeps a little more room around the table on a phone in landscape", () => {
    const room = { side: 0.06, top: 0.05 };
    expect(roomOn({ w: 1600, h: 900 }, room)).toBe(room);
    expect(roomOn({ w: 1600, h: 900 })).toBeUndefined();
    const phone = roomOn({ w: 844, h: 390 }, room);
    expect(phone?.side).toBeGreaterThan(room.side);
    expect(phone?.top).toBeGreaterThan(room.top);
    expect(roomOn({ w: 844, h: 390 })?.side).toBeGreaterThan(0);
  });
});
