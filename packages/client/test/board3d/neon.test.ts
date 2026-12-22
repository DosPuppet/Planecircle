/**
 * 3D board (PLAN-Y, PLAN-AA): the neon city keeps the table clear and nothing rises on its near side; its cars and its
 * dragon fly through no wall; its lamps fit their arrays; every word of its signs has its letters. The pure parts only
 * (no canvas, no WebGL: the ads' pictures and the deck's markings are left out).
 */
import { readdirSync, readFileSync } from "node:fs";
import { type BufferGeometry, type CanvasTexture, Color, type Mesh, Triangle, Vector3, Vector4 } from "three";
import { describe, expect, it } from "vitest";
import type { Bounds } from "../../src/board3d/arena";
import { Joinery } from "../../src/board3d/common/kit";
import { MAX_LAMPS } from "../../src/board3d/common/lamps";
import { createNoise } from "../../src/board3d/common/noise";
import type { Places } from "../../src/board3d/diorama";
import { ADS } from "../../src/board3d/neon/ads";
import { createAir } from "../../src/board3d/neon/air";
import { openBar } from "../../src/board3d/neon/bar";
import { furnish, type Vent } from "../../src/board3d/neon/districts";
import { cityGeometry, type Faces } from "../../src/board3d/neon/facades";
import { GLYPHS } from "../../src/board3d/neon/glyphs";
import { createHolograms, dragonWay } from "../../src/board3d/neon/holograms";
import { Paths } from "../../src/board3d/neon/paths";
import { AVENUE, type Building, LEDGE, type NeonPlan, neonPlan, WALK } from "../../src/board3d/neon/plan";
import { createRooftop, RAIL_TOP } from "../../src/board3d/neon/rooftop";
import { AD_SECONDS, createScreens, showing } from "../../src/board3d/neon/screens";
import { createSheen } from "../../src/board3d/neon/sheen";
import { hangSigns } from "../../src/board3d/neon/signs";
import { carWays, createTraffic, TRAIN_EVERY, TRAIN_LENGTH, trainAt } from "../../src/board3d/neon/traffic";
import { Tubes } from "../../src/board3d/neon/tubes";
import { createWeather, drops } from "../../src/board3d/neon/weather";

/** Tables of a laptop, a phone, an ultra-wide screen, a 32:9 one, a phone held upright (world units). */
const RIMS: Bounds[] = [
  { x0: -8, x1: 8, z0: -5.5, z1: 5.5 },
  { x0: -4.6, x1: 4.6, z0: -2.4, z1: 2.4 },
  { x0: -12.8, x1: 12.8, z0: -7, z1: 7 },
  { x0: -16.5, x1: 16.5, z0: -6.5, z1: 6.5 },
  { x0: -1.9, x1: 1.9, z0: -3.4, z1: 3.4 },
];

/** A duel's table inside a rim: two battlefields, a column of piles beside each. */
function table(rim: Bounds): Places {
  const pad = 0.2;
  const col = 1.2;
  const mid = (rim.z0 + rim.z1) / 2;
  const rows: [number, number][] = [
    [rim.z0 + pad, mid - pad],
    [mid + pad, rim.z1 - pad],
  ];
  return {
    rim,
    mats: rows.map(([z0, z1]) => ({ x0: rim.x0 + pad + col, x1: rim.x1 - pad, z0, z1 })),
    piles: rows.map(([z0, z1]) => ({ x0: rim.x0 + pad, x1: rim.x0 + pad + col - 0.15, z0, z1 })),
  };
}

const plans = RIMS.map((rim) => neonPlan(table(rim)));
const name = (p: NeonPlan) => `a rim ${(p.rim.x1 - p.rim.x0).toFixed(1)}×${(p.rim.z1 - p.rim.z0).toFixed(1)}`;
/** How far a place is outside of a rectangle (0: in it). */
const off = (b: Bounds, x: number, z: number) => Math.hypot(Math.max(0, b.x0 - x, x - b.x1), Math.max(0, b.z0 - z, z - b.z1));

/** Every place along a way, a few hundredths of a unit apart. */
function along(paths: Paths, row: number): Vector3[] {
  const n = Math.ceil((paths.lengths[row] as number) / 0.05);
  return Array.from({ length: n }, (_, i) => paths.at(row, i / n, new Vector3()));
}

/** The least distance between places and what is built, up to `reach` (triangle by triangle). */
function clearance(places: Vector3[], built: BufferGeometry[], reach: number): number {
  const cells = new Map<number, Vector3[]>();
  const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
  for (const at of places) {
    const k = key(Math.floor(at.x), Math.floor(at.y), Math.floor(at.z));
    const list = cells.get(k);
    if (list) list.push(at);
    else cells.set(k, [at]);
  }
  let least = reach;
  const t = new Triangle();
  const near = new Vector3();
  const [lo, hi] = [new Vector3(), new Vector3()];
  for (const g of built) {
    const at = g.getAttribute("position");
    const index = g.getIndex();
    const n = index ? index.count : at.count;
    for (let i = 0; i < n; i += 3) {
      const corner = (k: number) => (index ? index.getX(i + k) : i + k);
      t.setFromAttributeAndIndices(at, corner(0), corner(1), corner(2));
      hi.copy(t.a).max(t.b).max(t.c).addScalar(reach);
      // (The deep, where nothing flies.)
      if (hi.y < -15) continue;
      lo.copy(t.a).min(t.b).min(t.c).subScalar(reach);
      for (let x = Math.floor(lo.x); x <= hi.x; x++)
        for (let y = Math.max(-16, Math.floor(lo.y)); y <= hi.y; y++)
          for (let z = Math.floor(lo.z); z <= hi.z; z++)
            for (const p of cells.get(key(x, y, z)) ?? []) least = Math.min(least, t.closestPointToPoint(p, near).distanceTo(p));
    }
  }
  return least;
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

/** The city on a plan, as `neon.ts` builds it at the highest quality, but for what needs a canvas. */
function city(plan: NeonPlan) {
  const noise = createNoise();
  const air = createAir(noise);
  const sheen = createSheen();
  sheen.lay(plan);
  air.glow.lay(plan, () => new Color(0.1, 0.1, 0.1), 6);
  const eye = { value: new Vector3(0, 16.7, 14.2) };
  const train = { uTrain: { value: new Vector4() }, uTrainColor: { value: new Color() } };
  const works = new Joinery();
  const tubes = new Tubes();
  const vents: Vent[] = [];
  const floors: ((f: Faces) => void)[] = [];
  const faces = (add: (f: Faces) => void) => {
    floors.push(add);
  };
  const boards = hangSigns({ plan, air, works, tubes });
  furnish({ plan, works, air, tubes, vents, faces });
  const bar = openBar({ plan, works, air, tubes, faces });
  const colors = Array.from({ length: ADS }, (_, i) => new Color().setHSL(i / ADS, 1, 0.5));
  const atlas = { texture: null as unknown as CanvasTexture, colors };
  const screens = createScreens({ displays: plan.displays, boards, works, air, atlas, eye, haze: false });
  const top = createRooftop({ plan, air, sheen, train, tubes, vents });
  const holograms = createHolograms({ plan, air, pool: bar.pool, lamps: true });
  const traffic = createTraffic({ plan, air, eye, train, screens, amount: 1, lamps: true });
  const weather = createWeather({ plan, air, vents, rain: 1500, splashes: 240, puffs: 9 });
  const signs = tubes.build(air);
  const walls = cityGeometry(plan, (f) => {
    for (const add of floors) add(f);
  });
  const frames = works.build();
  return {
    air,
    screens,
    top,
    holograms,
    traffic,
    weather,
    signs,
    walls,
    frames,
    dispose() {
      for (const x of [screens, top, holograms, traffic, weather, signs, walls, frames, sheen, air, noise]) x.dispose();
    },
  };
}

describe("the neon city's plan", () => {
  for (const [i, p] of plans.entries())
    it(`${name(p)}: our roof under the table, the city below it, the towers beyond the far edge`, () => {
      const { roof, stage, rim, deck } = p;
      // Drawn in its own units: the table never smaller than the one the scenery is drawn for.
      expect(rim.x1 - rim.x0).toBeGreaterThanOrEqual(17.2 - 1e-9);
      expect(rim.z1 - rim.z0).toBeGreaterThanOrEqual(13 - 1e-9);
      expect(stage).toEqual({ x0: rim.x0 - WALK, x1: rim.x1 + WALK, z0: rim.z0 - WALK, z1: rim.z1 + WALK });
      expect(roof.x0).toBeCloseTo(stage.x0 - LEDGE.side, 9);
      expect(roof.z0).toBeCloseTo(stage.z0 - LEDGE.far, 9);
      for (const b of [...p.mats, ...p.piles]) expect(off(rim, b.x0, b.z0) + off(rim, b.x1, b.z1)).toBe(0);
      const clear = (b: Building) => b.x1 <= roof.x0 - 1.5 || b.x0 >= roof.x1 + 1.5 || b.z1 <= roof.z0 - AVENUE + 1e-9;
      for (const b of p.buildings) {
        const what = JSON.stringify(b);
        expect(b.x1, what).toBeGreaterThan(b.x0);
        expect(b.z1, what).toBeGreaterThan(b.z0);
        expect(b.top, what).toBeGreaterThan(p.street + 4);
        expect(clear(b), what).toBe(true);
        // Higher than our roof: across the avenue only. On the sides, well under it: the camera looks down on them.
        if (b.top > deck - 2) expect(b.z1, what).toBeLessThanOrEqual(roof.z0 - AVENUE + 1e-9);
      }
      // They do not stand in one another.
      for (const [k, a] of p.buildings.entries())
        for (const b of p.buildings.slice(k + 1))
          expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0, `${JSON.stringify(a)} ${JSON.stringify(b)}`).toBe(
            true,
          );
      expect(p.street).toBeLessThan(-15);
      // The same city every time.
      expect(neonPlan(table(RIMS[i] as Bounds))).toEqual(p);
    });

  /** The least room a way leaves to the buildings it passes, `over` their roofs aside. */
  const room = (p: NeonPlan, way: Vector3[], over: number) => {
    let least = Number.POSITIVE_INFINITY;
    for (const at of way) for (const b of p.buildings) if (at.y < b.top + over) least = Math.min(least, off(b, at.x, at.z));
    return least;
  };

  it("the ways of the cars: under our roof, off its edges, through no building", () => {
    for (const p of plans) {
      const paths = new Paths(carWays(p));
      for (const row of paths.lengths.keys()) {
        const way = along(paths, row);
        const what = `${name(p)}, way ${row}`;
        expect(Math.max(...way.map((at) => at.y)), what).toBeLessThan(p.deck - 1);
        // (The cross street passes far under our roof, where no one sees it.)
        const beside = way.filter((at) => at.y > -8);
        expect(Math.min(9, ...beside.map((at) => off(p.roof, at.x, at.z))), what).toBeGreaterThan(0.6);
        // (A car is 0.2 wide to each side of its way.)
        expect(room(p, way, 0.2), what).toBeGreaterThan(0.22);
      }
      paths.dispose();
    }
  });

  it("the dragon's round: beside our roof or beyond its far edge, never over the table, through no building", () => {
    for (const p of plans) {
      const paths = new Paths([dragonWay(p)]);
      const way = along(paths, 0);
      expect(Math.min(...way.map((at) => off(p.roof, at.x, at.z))), name(p)).toBeGreaterThan(0.9);
      // Higher than the deck, only beyond the far edge (the camera sees nothing there: the wet deck shows it).
      const high = way.filter((at) => at.y > p.deck - 1);
      expect(high.length).toBeGreaterThan(100);
      expect(Math.max(...high.map((at) => at.z)), name(p)).toBeLessThan(p.roof.z0 - 0.9);
      // (Its body is 0.37 at its thickest.)
      expect(room(p, way, 0.4), name(p)).toBeGreaterThan(0.38);
      paths.dispose();
    }
  });

  it("the maglev: beside our roof, gone before the next one", () => {
    for (const p of plans) {
      expect(p.roof.x0 - p.rail.x).toBeGreaterThan(0.5);
      expect(p.dragon.x1).toBeLessThan(p.rail.x - 0.5);
      expect(trainAt(p, 0)).toBeGreaterThan(p.roof.z1 + 5);
      expect(trainAt(p, TRAIN_EVERY - 0.01)).toBeNull();
      expect(trainAt(p, TRAIN_EVERY * 40 + 2)).toBeCloseTo(trainAt(p, 2) as number, 6);
      // It goes by our roof once, on its whole length.
      const beside = Array.from({ length: TRAIN_EVERY * 20 }, (_, i) => trainAt(p, i / 20)).filter(
        (z) => z !== null && z < p.roof.z1 && z + TRAIN_LENGTH > p.roof.z0,
      );
      expect(beside.length / 20).toBeGreaterThan(2);
      expect(beside.length / 20).toBeLessThan(TRAIN_EVERY / 4);
    }
  });

  it("the rain over the cards: few drops (readability)", () => {
    for (const p of plans) {
      const all = drops(p, 1500);
      const over = all.filter((d) => off(p.rim, d.x, d.z) === 0);
      const area = (b: Bounds) => (b.x1 - b.x0) * (b.z1 - b.z0);
      const around = { x0: p.roof.x0 - 8, x1: p.roof.x1 + 8, z0: p.roof.z0 - 5, z1: p.roof.z1 + 4 };
      const thick = (all.length - over.length) / (area(around) - area(p.rim));
      expect(over.length / area(p.rim) / thick).toBeLessThan(0.25);
      for (const d of all) expect(d.y).toBe(off(p.roof, d.x, d.z) === 0 ? p.deck : Math.min(d.y, -10));
    }
  });
});

describe("what the city is built of", () => {
  for (const p of plans)
    it(`${name(p)}: sound shapes, the table clear, nothing raised on the near side, lamps to spare`, () => {
      const c = city(p);
      sound(c.frames, "frames");
      sound(c.signs.mesh.geometry, "signs");
      sound(c.walls, "walls");
      sound(c.top.mesh.geometry, "rooftop");
      // On our roof: nothing on the table; past the far ledge nothing higher than the rail's tube.
      const over = (g: BufferGeometry, what: string) => {
        const at = g.getAttribute("position");
        for (let i = 0; i < at.count; i++) {
          const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
          if (y < p.deck + 0.005 || off(p.roof, x, z) > 0) continue;
          const where = `${what} ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`;
          if (off(p.rim, x, z) === 0) expect(y, where).toBeLessThan(p.deck);
          if (z > p.stage.z0) expect(y, where).toBeLessThan(RAIL_TOP + 0.04);
          // The near edge is flat: no more than a cable or a lamp set in the ground, but for the rails' ends.
          if (z > p.stage.z1 && x > p.stage.x0 && x < p.stage.x1) expect(y, where).toBeLessThan(0.02);
        }
      };
      over(c.top.mesh.geometry, "rooftop");
      over(c.signs.mesh.geometry, "tube");
      over(c.frames, "frame");
      expect(c.air.lamps.count).toBeLessThanOrEqual(MAX_LAMPS - 4);
      // The cars and the dragon pass clear of all of it: the signs that stand out, the pillars, the balconies.
      const built = [c.frames, c.signs.mesh.geometry, c.walls, c.screens.mesh.geometry];
      const cars = new Paths(carWays(p));
      for (const row of cars.lengths.keys()) expect(clearance(along(cars, row), built, 0.5), `way ${row}`).toBeGreaterThan(0.25);
      const round = new Paths([dragonWay(p)]);
      expect(clearance(along(round, 0), built, 0.6), "dragon").toBeGreaterThan(0.38);
      cars.dispose();
      round.dispose();
      c.dispose();
    });

  it("the drones hover off our roof's sides, the airship high beyond the far edge, whatever the time", () => {
    const [p] = plans as [NeonPlan];
    const c = city(p);
    const bodies = c.traffic.mirrored.slice(3) as Mesh[];
    expect(bodies).toHaveLength(2);
    for (let t = 0; t < 200; t += 0.25) {
      c.traffic.update(t);
      for (const b of bodies) {
        expect(off(p.roof, b.position.x, b.position.z)).toBeGreaterThan(0.9);
        expect(b.position.z).toBeLessThan(p.rim.z1 - 1);
      }
      for (const ship of c.traffic.unseen) {
        expect(ship.position.z).toBeLessThan(p.roof.z0 - 1.6);
        expect(ship.position.y).toBeGreaterThan(15);
      }
      // The lamps that follow the cars: where they are, or out.
      for (const at of c.air.uniforms.uLampAt.value) expect(Number.isFinite(at.x + at.y + at.z + at.w)).toBe(true);
    }
    c.dispose();
  });

  it("a sign's light: on what is near it, of its color, none farther than it reaches", () => {
    const noise = createNoise();
    const air = createAir(noise);
    const [p] = plans as [NeonPlan];
    air.glow.lay(p, () => new Color(0, 0, 0), 6);
    air.glow.add(-14, -6, -4, "#ff0000", 5, 4);
    const at = (x: number, y: number, z: number) => air.glow.at(x, y, z).toArray();
    const [r, g] = at(-14, -6, -4) as [number, number, number];
    expect(r).toBeGreaterThan(1);
    expect(g).toBe(0);
    expect((at(-14, -6, -1.6) as number[])[0]).toBeLessThan(r);
    expect(at(-14, -6, 4)).toEqual([0, 0, 0]);
    air.dispose();
    noise.dispose();
  });
});

describe("the city's screens and signs", () => {
  it("a screen shows its ads in turn, each for a while, torn only as it changes", () => {
    for (let seed = 1; seed < 12; seed++) {
      const seen = new Set<number>();
      let last = showing(seed, 0).ad;
      let torn = 0;
      const steps = ADS * AD_SECONDS * 10;
      for (let i = 0; i <= steps; i++) {
        const now = showing(seed, i / 10);
        expect(now.torn).toBeGreaterThanOrEqual(0);
        expect(now.torn).toBeLessThanOrEqual(1);
        // It changes under the glitch.
        if (now.ad !== last) expect(now.torn).toBeGreaterThan(0.7);
        if (now.torn > 0) torn++;
        last = now.ad;
        seen.add(now.ad);
      }
      expect(seen.size).toBe(ADS);
      expect(torn / steps).toBeLessThan(0.15);
    }
  });

  it("every letter the city writes has its strokes, and none is drawn for nothing", () => {
    const dir = new URL("../../src/board3d/neon/", import.meta.url);
    const source = readdirSync(dir)
      .filter((f) => f !== "glyphs.ts")
      .map((f) => readFileSync(new URL(f, dir), "utf8"))
      .join("\n");
    const letters = new Set([...source].filter((c) => /[\u3000-\u9fff]/.test(c)));
    // The words in Latin letters: the signs' (`text: "…"`), the maglev's number and its line.
    const words = [...source.matchAll(/text: "([^"]+)"/g), ...source.matchAll(/\[\.\.\."([^"]+)"\]/g)].map((m) => m[1] as string);
    expect(words.length).toBeGreaterThan(5);
    for (const c of [...words.join(""), "8"]) if (c !== " ") letters.add(c);
    for (const c of letters) expect(GLYPHS[c]?.length, c).toBeGreaterThan(0);
    expect(Object.keys(GLYPHS).filter((c) => !letters.has(c))).toEqual([]);
    for (const [c, strokes] of Object.entries(GLYPHS))
      for (const [x, y] of strokes.flat()) expect(x >= 0 && x <= 10 && y >= 0 && y <= 10, c).toBe(true);
  });
});

describe("the ways through the city", () => {
  it("a table of places, evenly spaced, read between two of them; a round comes back to its start", () => {
    const paths = new Paths([
      {
        points: [
          [0, 0, 0],
          [4, 0, 0],
          [10, 0, 0],
        ],
      },
      {
        closed: true,
        points: [
          [1, 0, 0],
          [0, 0, 1],
          [-1, 0, 0],
          [0, 0, -1],
        ],
      },
    ]);
    expect(paths.lengths[0]).toBeCloseTo(10, 2);
    const at = new Vector3();
    for (const u of [0, 0.1, 0.25, 0.5, 0.93]) expect(paths.at(0, u, at).x).toBeCloseTo(10 * u, 1);
    // Wrapped: a share past the end starts again.
    expect(paths.at(0, 3.25, at).x).toBeCloseTo(2.5, 1);
    expect(paths.at(0, -0.75, at).x).toBeCloseTo(2.5, 1);
    expect(paths.at(1, 0, new Vector3()).distanceTo(paths.at(1, 0.99999, new Vector3()))).toBeLessThan(0.01);
    paths.dispose();
  });
});
