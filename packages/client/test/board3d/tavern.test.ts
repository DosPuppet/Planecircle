/**
 * 3D board (PLAN-W, PLAN-AB): the tavern hides no card (whatever stands in its hall or flies over it, from where the
 * camera looks), nothing rises on the table's near side, no one stands in the table; its lamps fit their arrays in every
 * season; its shapes are sound; the hall takes the game and comes back to rest. The pure parts only (no canvas, no
 * WebGL: the leather's tooling, the windows' panes and the baked shadows are left out).
 */
import { type BufferGeometry, type InstancedBufferAttribute, type Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { Bounds } from "../../src/board3d/arena";
import { frameSeats, roomOn } from "../../src/board3d/camera";
import { Joinery } from "../../src/board3d/common/kit";
import { LampField, LISTS, MAX_LAMPS, SLOTS } from "../../src/board3d/common/lamps";
import { DIORAMA_ROOM, type Places, type Season } from "../../src/board3d/diorama";
import type { Fx3d } from "../../src/board3d/fxmap";
import { type Rect, tableBounds, toWorld } from "../../src/board3d/seats";
import { Candles } from "../../src/board3d/tavern/candles";
import { breathing, createDragon, sigh } from "../../src/board3d/tavern/dragon";
import { furnish } from "../../src/board3d/tavern/hall";
import { createHearth } from "../../src/board3d/tavern/hearth";
import { CALM, type Mood, moments, moved, Temper } from "../../src/board3d/tavern/mood";
import { FLOOR, GROWN, type TavernPlan, TOP, tavernPlan } from "../../src/board3d/tavern/plan";
import type { Room } from "../../src/board3d/tavern/room";
import { seasonSpots } from "../../src/board3d/tavern/seasons";
import { createTable } from "../../src/board3d/tavern/table";
import { createDust, createPixie, createTrick, createVapors } from "../../src/board3d/tavern/wonders";

const SEASONS: Season[] = ["winter", "spring", "summer", "autumn"];

/** A laptop, a phone held sideways, an ultra-wide screen, a 32:9 one, a phone held upright, a table for four. */
const SCREENS = [
  { w: 1536, h: 864, players: 2 },
  { w: 844, h: 390, players: 2 },
  { w: 2560, h: 1080, players: 2 },
  { w: 3840, h: 1080, players: 2 },
  { w: 390, h: 844, players: 2 },
  { w: 1920, h: 1080, players: 4 },
] as const;

/** The plan on a screen, as the scene lays the table there, and where the camera is (plan units). */
function on({ w, h, players }: (typeof SCREENS)[number]): { plan: TavernPlan; eye: Vector3; what: string } {
  const seats = ["p1", "p2", "p3", "p4"].slice(0, players);
  const insets = h < 520 ? { top: 44, center: 30, bottom: 90 } : { top: 70, center: 64, bottom: 150 };
  const { table, framing } = frameSeats({ w, h }, seats, insets, roomOn({ w, h }, DIORAMA_ROOM.tavern));
  const box = (r: Rect, inset: number): Bounds => {
    const a = toWorld(table, r.x + inset, r.y + inset);
    const b = toWorld(table, r.x + r.w - inset, r.y + r.h - inset);
    return { x0: a.x, x1: b.x, z0: a.z, z1: b.z };
  };
  const all = tableBounds(table);
  const places: Places = {
    rim: { x0: all.x0 - 0.18, x1: all.x1 + 0.18, z0: all.z0 - 0.18, z1: all.z1 + 0.18 },
    mats: table.seats.map((s) => box(s.zone, 6)),
    piles: table.seats.map((s) => box(s.piles, 6)),
  };
  const plan = tavernPlan(places);
  return { plan, eye: new Vector3(...framing.eye).divideScalar(plan.unit), what: `${w}×${h}, ${players} players` };
}
const VIEWS = SCREENS.map(on);

/** How far a place is outside of a rectangle (0: in it). */
const off = (b: Bounds, x: number, z: number) => Math.hypot(Math.max(0, b.x0 - x, x - b.x1), Math.max(0, b.z0 - z, z - b.z1));

/** The room without what needs a canvas. */
function bareRoom(): Room {
  const lamps = new LampField();
  const uniforms = { ...lamps.uniforms, uTime: { value: 0 }, uNoise: { value: null } };
  return { lamps, uniforms, dispose: () => lamps.dispose() } as unknown as Room;
}

/** The hall on a plan, as `tavern.ts` builds it at the highest quality. */
function hall(plan: TavernPlan, season: Season) {
  const room = bareRoom();
  const candles = new Candles(room);
  const fixtures = new Joinery();
  const chimney = new Joinery();
  const table = createTable({ plan, works: fixtures, material: undefined, room });
  const hearth = createHearth({ plan, works: chimney, room, candles, material: undefined });
  const { areas, vents, trick: over } = furnish(plan, candles, season);
  const dragon = createDragon(room, plan.dragon, 1.25);
  const works = [chimney.build(), hearth.mesh.geometry];
  const folk: BufferGeometry[] = [];
  let people = 0;
  for (const a of areas) {
    if (!a.works.empty) works.push(a.works.build());
    people += a.folk.people;
    if (a.folk.people) folk.push(a.folk.build());
  }
  const fixed = room.lamps.count;
  const flames = candles.build();
  const pixie = createPixie(room, plan);
  const trick = createTrick(room, over, 220);
  const own = fixtures.build();
  const all = [table, hearth, dragon, flames, pixie, trick];
  return {
    room,
    table,
    own,
    works,
    folk,
    people,
    dragon,
    vents,
    over,
    fixed,
    flames,
    pixie,
    dispose() {
      for (const x of [...all, ...works, ...folk, own, room]) x.dispose();
    },
  };
}

/** Its lamps: all lit, none crowded out of a cell of their map. */
function lamps(h: ReturnType<typeof hall>, eye: Vector3) {
  const { lamps } = h.room;
  expect(lamps.count).toBeLessThan(MAX_LAMPS);
  // The two that move come after those whose shadows are baked.
  expect(lamps.count - h.fixed).toBe(2);
  lamps.chart(eye, FLOOR);
  let most = 0;
  for (const list of Object.values(LISTS))
    for (let x = -19.6; x < 20; x += 0.8)
      for (let z = -14.6; z < 12; z += 0.8) most = Math.max(most, lamps.listed(list, x, z).length);
  expect(most).toBeLessThan(SLOTS);
}

/** Every place of a shape, one after the other. */
function* places(g: BufferGeometry): Generator<Vector3> {
  const at = g.getAttribute("position");
  const p = new Vector3();
  for (let i = 0; i < at.count; i++) yield p.fromBufferAttribute(at, i);
}

/** Where the line of sight through a place meets the plane of the cards: what it hides there. */
function hidden(eye: Vector3, p: Vector3): { x: number; z: number } {
  const k = eye.y / (eye.y - p.y);
  return { x: eye.x + (p.x - eye.x) * k, z: eye.z + (p.z - eye.z) * k };
}

/** Every normal one unit long, every number finite: a shader that normalizes a zero spreads black over the picture. */
function sound(g: BufferGeometry, what: string) {
  const at = g.getAttribute("position").array;
  const n = g.getAttribute("normal").array;
  let worst = 0;
  let broken = 0;
  for (let i = 0; i < at.length; i++) if (!Number.isFinite(at[i])) broken++;
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i] as number, n[i + 1] as number, n[i + 2] as number);
    if (Number.isFinite(l)) worst = Math.max(worst, Math.abs(l - 1));
    else broken++;
  }
  expect(broken, `${what}: numbers`).toBe(0);
  expect(worst, `${what}: normals`).toBeLessThan(1e-3);
}

describe("the tavern's plan", () => {
  it("a great table around the battlefields, everything else beside it or beyond it, the same every time", () => {
    for (const [i, { plan: p, what }] of VIEWS.entries()) {
      // Drawn in its own units: the table never smaller than the one the hall is drawn for.
      expect(p.rim.x1 - p.rim.x0, what).toBeGreaterThanOrEqual(17.2 - 1e-9);
      expect(p.rim.z1 - p.rim.z0, what).toBeGreaterThanOrEqual(13 - 1e-9);
      for (const b of [...p.mats, ...p.piles]) expect(off(p.rim, b.x0, b.z0) + off(p.rim, b.x1, b.z1), what).toBe(0);
      expect(off(p.table, p.rim.x0, p.rim.z0) + off(p.table, p.rim.x1, p.rim.z1), what).toBe(0);
      for (const [name, s] of Object.entries({
        hearth: p.hearth,
        bar: p.bar,
        dragon: p.dragon,
        armchair: p.armchair,
        round: p.round,
        bard: p.bard,
      }))
        expect(off(p.table, s.x, s.z), `${what}: ${name}`).toBeGreaterThan(0.6);
      expect(on(SCREENS[i] as (typeof SCREENS)[number]).plan).toEqual(p);
    }
  });
});

describe("what fills the hall", () => {
  for (const [i, { plan: p, eye, what }] of VIEWS.entries())
    it(`${what}: sound, off the cards, nothing raised on the near side, no one in the table, lamps to spare`, () => {
      const season = SEASONS[i % SEASONS.length] as Season;
      const h = hall(p, season);
      expect(h.people).toBeGreaterThan(35);
      lamps(h, eye);
      const cards = [...p.mats, ...p.piles];
      const shapes: [BufferGeometry, string][] = [
        [h.table.mesh.geometry, "boards"],
        [h.own, "table"],
        ...h.works.map((g, n): [BufferGeometry, string] => [g, `works ${n}`]),
        ...h.folk.map((g, n): [BufferGeometry, string] => [g, `folk ${n}`]),
        [h.dragon.geometry, "dragon"],
      ];
      for (const [g, name] of shapes) {
        sound(g, name);
        let nearest = 9;
        let low = -9;
        let inside = 0;
        for (const at of places(g)) {
          // What rises over the table's top hides nothing of a battlefield nor of a pile.
          if (at.y > TOP + 0.02) {
            const foot = hidden(eye, at);
            for (const b of cards) nearest = Math.min(nearest, off(b, foot.x, foot.z));
          }
          // Before the table's near edge, between its corners, the way to the hand is free.
          if (at.z > p.rim.z1 && at.x > p.table.x0 && at.x < p.table.x1) low = Math.max(low, at.y);
          // Under its top, no one and nothing stands in it.
          if (name !== "table" && name !== "boards" && at.y < TOP - 0.1 && off(p.table, at.x, at.z) === 0) {
            const deep = Math.min(at.x - p.table.x0, p.table.x1 - at.x, at.z - p.table.z0, p.table.z1 - at.z);
            inside = Math.max(inside, deep);
          }
        }
        expect(nearest, `${name}: from the cards`).toBeGreaterThan(0.1);
        expect(low, `${name}: near side`).toBeLessThan(0.02);
        expect(inside, `${name}: in the table`).toBeLessThan(0.12);
      }
      // The flames, their halo aside.
      const at = h.flames.mesh.geometry.getAttribute("aAt") as InstancedBufferAttribute;
      for (let n = 0; n < at.count; n++) {
        const foot = hidden(eye, new Vector3(at.getX(n), at.getY(n) + at.getW(n), at.getZ(n)));
        for (const b of cards) expect(off(b, foot.x, foot.z), `flame ${n}`).toBeGreaterThan(at.getW(n));
      }
      h.dispose();
    });

  it("its lamps, in every season", () => {
    const [{ plan, eye }] = VIEWS as [(typeof VIEWS)[number]];
    for (const season of SEASONS) {
      const h = hall(plan, season);
      lamps(h, eye);
      h.dispose();
    }
  });

  it("the season's corner stands clear of those who watch the game", () => {
    // (On the narrowest tables, where they are the closest.)
    for (const { plan, what } of VIEWS.filter((v) => v.plan.rim.x1 - v.plan.rim.x0 < 17.3)) {
      const h = hall(plan, "winter");
      const { corner } = seasonSpots(plan);
      let nearest = 9;
      for (const g of h.folk)
        for (const at of places(g)) nearest = Math.min(nearest, Math.hypot(at.x - corner.x, at.z - corner.z));
      expect(nearest, what).toBeGreaterThan(0.2 * GROWN);
      h.dispose();
    }
  });

  it("the dragon sleeps on its rug and breathes out over it; smoke rises from what smokes", () => {
    const [{ plan: p }] = VIEWS as [(typeof VIEWS)[number]];
    const h = hall(p, "spring");
    let [wide, low] = [0, 9];
    for (const at of places(h.dragon.geometry)) {
      wide = Math.max(wide, Math.hypot(at.x - p.dragon.x, at.z - p.dragon.z));
      low = Math.min(low, at.y);
    }
    expect(wide).toBeLessThan(1.4);
    expect(low).toBeGreaterThan(FLOOR - 0.01);
    const { breath, ahead } = h.dragon;
    expect(breath.y).toBeGreaterThan(FLOOR);
    expect(Math.hypot(breath.x - p.dragon.x, breath.z - p.dragon.z)).toBeLessThan(1.2);
    expect(ahead.length()).toBeCloseTo(1, 6);
    expect(h.vents.length).toBeGreaterThan(0);
    for (const v of h.vents) {
      expect(v.at.y).toBeGreaterThan(FLOOR);
      expect(off(p.table, v.at.x, v.at.z)).toBeGreaterThan(0);
    }
    // The young mage's spell turns over the round table.
    expect(Math.hypot(h.over.x - p.round.x, h.over.z - p.round.z)).toBeLessThan(1);
    h.dispose();
    // It breathes in, then out, and smokes only as it breathes out.
    for (let t = 0; t < 12; t += 0.05) {
      expect(breathing(t)).toBeGreaterThanOrEqual(0);
      expect(breathing(t)).toBeLessThanOrEqual(1);
      if (sigh(t) > 0.05) expect(breathing(t + 0.05)).toBeLessThan(breathing(t));
    }
  });
});

describe("what drifts and flies", () => {
  it("the pixie's rounds never pass before a card", () => {
    for (const { plan, eye, what } of VIEWS) {
      const room = bareRoom();
      const pixie = createPixie(room, plan);
      const at = (pixie.mesh.geometry as BufferGeometry).getAttribute("aAt");
      const p = new Vector3();
      let nearest = 9;
      let far = 0;
      const last = new Vector3();
      for (let t = 0; t < 230; t += 0.1) {
        pixie.update?.(t);
        p.fromBufferAttribute(at, 0);
        const foot = hidden(eye, p);
        for (const b of [...plan.mats, ...plan.piles]) nearest = Math.min(nearest, off(b, foot.x, foot.z));
        expect(p.y, what).toBeGreaterThan(TOP + 0.2);
        if (t > 0) far = Math.max(far, p.distanceTo(last));
        last.copy(p);
        // Her lamp goes with her.
        const lamp = room.lamps.uniforms.uLampAt.value[0];
        expect(Math.hypot((lamp?.x ?? 0) - p.x, (lamp?.z ?? 0) - p.z)).toBeLessThan(1e-5);
      }
      // (Her body and her wings: a tenth of a unit to each side.)
      expect(nearest, what).toBeGreaterThan(0.1);
      // No leap from one frame to the next, round after round.
      expect(far, what).toBeLessThan(0.35);
      pixie.dispose();
      room.dispose();
    }
  });

  it("the drifting things are built once, as many as asked", () => {
    const [{ plan }] = VIEWS as [(typeof VIEWS)[number]];
    const room = bareRoom();
    const count = (m: Mesh) => (m.geometry as unknown as { instanceCount: number }).instanceCount;
    const dust = createDust(room, plan, { value: new Vector3() }, 320);
    const vapors = createVapors(room, [{ at: new Vector3(), size: 0.5 }]);
    expect(count(dust.mesh)).toBe(320);
    expect(count(vapors.mesh)).toBe(9);
    dust.dispose();
    vapors.dispose();
    room.dispose();
  });
});

describe("how the hall takes the game", () => {
  const fx = (kind: Fx3d["kind"], more: Partial<Fx3d> = {}) => moved({ kind, ...more });

  it("the harder the blow the louder the cheer; a great one wakes the dragon", () => {
    const [scratch, wound, blow] = [1, 3, 7].map((amount) => fx("burst", { amount })) as [
      Partial<Mood>,
      Partial<Mood>,
      Partial<Mood>,
    ];
    expect(scratch.cheer).toBeLessThan(wound.cheer as number);
    expect(wound.cheer).toBeLessThan(blow.cheer as number);
    expect(blow).toEqual({ cheer: 1, flare: 1, awake: 1 });
    expect(wound.awake).toBe(0);
    // (A player's own wound counts as much.)
    expect(fx("wound", { amount: 7 })).toEqual(blow);
    expect(fx("finale")).toMatchObject({ cheer: 1, awake: 1 });
    // A spell bursts over the round table and stirs the candles; an ability only sparks.
    expect(fx("rune", { rune: "spell" }).burst).toBe(1);
    expect(fx("rune", { rune: "spell" }).stir).toBeGreaterThan(0);
    expect(fx("rune", { rune: "ability" }).burst).toBeLessThan(0.5);
  });

  it("each feeling rises at once and dies away; at rest, nothing moves", () => {
    const temper = new Temper();
    temper.step(1 / 60);
    expect(temper.now).toEqual(CALM);
    temper.feel({ cheer: 1, flare: 1 });
    temper.feel({ cheer: 0.3 });
    let most = 0;
    for (let i = 0; i < 40; i++) {
      temper.step(1 / 60);
      most = Math.max(most, temper.now.cheer);
      for (const v of Object.values(temper.now)) expect(v >= 0 && v <= 1).toBe(true);
    }
    expect(most).toBeGreaterThan(0.6);
    expect(temper.now.stir).toBe(0);
    // (A page that slept: one step, not a leap.)
    temper.step(300);
    expect(temper.now.cheer).toBeGreaterThan(0.2);
    for (let i = 0; i < 60 * 20; i++) temper.step(1 / 60);
    expect(temper.now).toEqual(CALM);
  });

  it("its own moments come round, brief: a log that settles, a draught", () => {
    let logs = 0;
    let blows = 0;
    const steps = 53 * 71 * 4;
    for (let i = 0; i < steps; i++) {
      const { log, draught } = moments(i / 4);
      expect(log >= 0 && log <= 1 && draught >= 0 && draught <= 1).toBe(true);
      if (log > 0) logs++;
      if (draught > 0.01) blows++;
    }
    expect(logs / steps).toBeGreaterThan(0.02);
    expect(logs / steps).toBeLessThan(0.1);
    expect(blows / steps).toBeGreaterThan(0.02);
    expect(blows / steps).toBeLessThan(0.1);
  });
});
