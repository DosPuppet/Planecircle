/**
 * 3D board (PLAN-X, PLAN-Z): the shrine's scenery stands around the table, never on it; its lamps' map lists every lamp
 * that matters; its noise is smooth; its shapes have sound normals. The pure parts only (no canvas, no WebGL).
 */
import { type BufferGeometry, Color, Vector3, type Vector4 } from "three";
import { describe, expect, it } from "vitest";
import type { Bounds } from "../../src/board3d/arena";
import { Joinery } from "../../src/board3d/common/kit";
import { HALO, LampField, LISTS, MAX_LAMPS, SLOTS, WATER_REACH } from "../../src/board3d/common/lamps";
import { createNoise, fractal, hash, sequence } from "../../src/board3d/common/noise";
import type { Places } from "../../src/board3d/diorama";
import { bridge, pagoda, TORII, torii } from "../../src/board3d/shrine/buildings";
import { births, OVER_TABLE } from "../../src/board3d/shrine/fall";
import { DRAG, showBursts } from "../../src/board3d/shrine/fireworks";
import { snowRidge } from "../../src/board3d/shrine/kit";
import { HANGING, lanternPosts } from "../../src/board3d/shrine/lanterns";
import { KOI_RING } from "../../src/board3d/shrine/life";
import { loop } from "../../src/board3d/shrine/paths";
import { shrinePlan, WALK } from "../../src/board3d/shrine/plan";
import { SEASONS } from "../../src/board3d/shrine/season";
import { moonlight } from "../../src/board3d/shrine/sky";
import { BRIDGE_HALF, pillars, railPosts, railRuns } from "../../src/board3d/shrine/stage";
import { HEM, squares } from "../../src/board3d/shrine/tatami";
import { growTree } from "../../src/board3d/shrine/trees";
import { tideAt } from "../../src/board3d/shrine/water";
import { CROSS_EVERY, CROSS_FOR, obakeAt, walkwayLoop } from "../../src/board3d/shrine/yokai";

/** Tables of a laptop, a phone, an ultra-wide screen (world units). */
const RIMS: Bounds[] = [
  { x0: -8, x1: 8, z0: -5.5, z1: 5.5 },
  { x0: -4.6, x1: 4.6, z0: -2.4, z1: 2.4 },
  { x0: -12.8, x1: 12.8, z0: -7, z1: 7 },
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

const plans = RIMS.map((rim) => shrinePlan(table(rim)));
const inside = (b: Bounds, x: number, z: number, by = 0) => x > b.x0 - by && x < b.x1 + by && z > b.z0 - by && z < b.z1 + by;

/** Every normal one unit long, every number finite: a shader that normalizes a zero spreads black over the picture. */
function sound(g: BufferGeometry, what: string) {
  const at = g.getAttribute("position");
  const n = g.getAttribute("normal");
  let worst = 0;
  let broken = 0;
  for (let i = 0; i < at.count; i++) {
    if (![at.getX(i), at.getY(i), at.getZ(i)].every(Number.isFinite)) broken++;
    worst = Math.max(worst, Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) || 0);
    if (!Number.isFinite(n.getX(i) + n.getY(i) + n.getZ(i))) broken++;
  }
  expect(broken, `${what}: numbers`).toBe(0);
  expect(worst, `${what}: normals`).toBeLessThan(1e-3);
}

describe("the shrine's plan", () => {
  for (const p of plans)
    it(`a rim ${(p.rim.x1 - p.rim.x0).toFixed(1)}×${(p.rim.z1 - p.rim.z0).toFixed(1)}: the stage over the water, the land around it`, () => {
      const { stage, rim, level } = p;
      // Drawn in its own units: the table never smaller than the one the scenery is drawn for.
      expect(rim.x1 - rim.x0).toBeGreaterThanOrEqual(17.2 - 1e-9);
      expect(rim.z1 - rim.z0).toBeGreaterThanOrEqual(13 - 1e-9);
      expect(stage).toEqual({ x0: rim.x0 - WALK, x1: rim.x1 + WALK, z0: rim.z0 - WALK, z1: rim.z1 + WALK });
      for (const b of [...p.mats, ...p.piles]) expect(inside(rim, b.x0, b.z0) && inside(rim, b.x1, b.z1)).toBe(true);
      // Under the stage, the seabed (no land through the deck).
      for (let x = stage.x0; x <= stage.x1; x += 0.5)
        for (let z = stage.z0; z <= stage.z1; z += 0.5) expect(p.height(x, z), `${x}, ${z}`).toBeLessThan(level - 0.4);
      // The torii stands in the water off the far left corner, clear of the deck: its two pillars, the legs beside them.
      for (const side of [-1, 1])
        for (const z of [-0.52, 0, 0.52]) {
          const foot = new Vector3((side * TORII.span) / 2, 0, z)
            .applyAxisAngle(new Vector3(0, 1, 0), p.torii.turn)
            .multiplyScalar(p.torii.size);
          const [fx, fz] = [p.torii.x + foot.x, p.torii.z + foot.z];
          expect(p.height(fx, fz), `torii ${fx}, ${fz}`).toBeLessThan(level - 0.25);
          expect(inside(stage, fx, fz, 0.6)).toBe(false);
          // The fire's rock clear of it.
          expect(Math.hypot(fx - p.fire.x, fz - p.fire.z)).toBeGreaterThan(0.42 + 0.16);
        }
      expect(p.height(p.fire.x, p.fire.z)).toBeLessThan(level - 0.3);
      // The pagoda on dry land, its steps too, its eaves (0.83 out, at the corners 1.17) off the deck.
      const base = 0.81 * p.pagoda.size;
      for (const [dx, dz] of [
        [0, 0],
        [-base, 0],
        [base, 0],
        [0, -base],
        [0, base],
      ] as const)
        expect(p.height(p.pagoda.x + dx, p.pagoda.z + dz), `pagoda ${dx}, ${dz}`).toBeGreaterThan(level + 0.05);
      expect(p.pagoda.x - 1.17 * p.pagoda.size - stage.x1).toBeGreaterThan(0.4);
      // The bridge from the stage's side to dry land.
      expect(p.bridge.z).toBeGreaterThan(stage.z0 + 1);
      expect(p.bridge.z).toBeLessThan(stage.z1 - 1);
      expect(p.height(p.bridge.x, p.bridge.z)).toBeGreaterThan(level + 0.05);
      // The same shores every time.
      expect(shrinePlan(table(RIMS[plans.indexOf(p)] as Bounds)).height(3.3, -20.1)).toBe(p.height(3.3, -20.1));
    });

  it("the tide: a few hundredths of a unit, two minutes from high to high", () => {
    const samples = Array.from({ length: 241 }, (_, i) => tideAt(i / 2));
    expect(Math.max(...samples)).toBeCloseTo(0.04, 3);
    expect(Math.min(...samples)).toBeCloseTo(-0.04, 3);
    expect(tideAt(0)).toBeCloseTo(tideAt(120), 9);
  });

  it("the railings: none on the near side (they would rise into your battlefield), an opening for the bridge", () => {
    for (const p of plans) {
      const runs = railRuns(p);
      for (const [, az, , bz] of runs) expect(Math.max(az, bz)).toBeLessThan(p.stage.z1 - 0.4);
      // On the right side, nothing within the opening; the posts once each.
      const right = runs.filter(([ax, , bx]) => ax > p.stage.x1 - 0.5 && bx > p.stage.x1 - 0.5);
      expect(right).toHaveLength(2);
      for (const [, az, , bz] of right)
        expect(Math.min(az, bz) >= p.bridge.z + BRIDGE_HALF - 1e-9 || Math.max(az, bz) <= p.bridge.z - BRIDGE_HALF + 1e-9).toBe(
          true,
        );
      const posts = railPosts(p);
      for (const [i, [x, z]] of posts.entries()) {
        expect(posts.findIndex(([a, b]) => Math.hypot(a - x, b - z) < 0.01)).toBe(i);
        // On the walkway's edge, never on the table.
        expect(inside(p.stage, x, z)).toBe(true);
        expect(inside(p.rim, x, z, 0.3)).toBe(false);
      }
      // The pillars under the deck's edge, once each.
      const feet = pillars(p);
      expect(feet.length).toBeGreaterThan(20);
      for (const [i, f] of feet.entries()) {
        expect(inside(p.stage, f.x, f.z)).toBe(true);
        expect(feet.findIndex((o) => Math.hypot(o.x - f.x, o.z - f.z) < 0.05)).toBe(i);
      }
    }
  });

  it("the lanterns on the railings: enough to light the walkway, never so many that the night has no lamp left", () => {
    // Two more tables, longer: a phone held upright, a 32:9 screen.
    const long = [
      { x0: -1.9, x1: 1.9, z0: -3.4, z1: 3.4 },
      { x0: -16.5, x1: 16.5, z0: -6.5, z1: 6.5 },
    ].map((rim) => shrinePlan(table(rim)));
    for (const p of [...plans, ...long]) {
      const n = lanternPosts(p).length;
      expect(n).toBeLessThanOrEqual(HANGING);
      expect(n).toBeGreaterThan(HANGING / 2);
    }
    // The others at the highest quality: 14 on the water, 6 of stone, 5 windows, 12 spirits, 3 under the trees, the
    // fire, 2 bursts of fireworks.
    expect(HANGING + 14 + 6 + 5 + 12 + 3 + 1 + 2).toBeLessThanOrEqual(MAX_LAMPS);
  });

  it("the mats' squares: nearly square, about a card and a half wide", () => {
    for (const p of plans)
      for (const b of p.mats) {
        const { cols, rows } = squares(b);
        const w = (b.x1 - b.x0 - 2 * HEM) / cols;
        const d = (b.z1 - b.z0 - 2 * HEM) / rows;
        expect(w / d).toBeGreaterThan(0.8);
        expect(w / d).toBeLessThan(1.25);
        expect(d).toBeGreaterThan(1.1);
        expect(d).toBeLessThan(2.6);
      }
  });
});

describe("the shrine's seasons", () => {
  it("cherries and their petals in spring, green maples in summer, red ones in autumn, a plum in the snow in winter", () => {
    const { spring, summer, autumn, winter } = SEASONS;
    for (const tree of [spring.near, spring.far]) expect([tree.kind, tree.foliage?.tile]).toEqual(["cherry", "blossom"]);
    expect(spring.falling?.kind).toBe("petal");
    for (const look of [summer, autumn])
      for (const tree of [look.near, look.far]) expect([tree.kind, tree.foliage?.tile]).toEqual(["maple", "maple"]);
    expect(summer.falling).toBeNull();
    expect(autumn.falling?.kind).toBe("leaf");
    const hue = (c: string | undefined) => new Color(c).getHSL({ h: 0, s: 0, l: 0 }).h * 360;
    for (const c of summer.near.foliage?.colors ?? []) expect(hue(c)).toBeGreaterThan(80);
    for (const c of autumn.near.foliage?.colors ?? []) expect(hue(c)).toBeLessThan(40);
    // Winter: the plum in flower by the bridge, the other tree bare, its twigs showing.
    expect([winter.near.kind, winter.near.foliage?.tile, winter.far.foliage]).toEqual(["plum", "plum", null]);
    expect(winter.falling?.kind).toBe("snow");
    for (const [name, look] of Object.entries(SEASONS)) {
      expect(look.snow > 0, name).toBe(name === "winter");
      expect(look.pine.tile, name).toBe("needles");
    }
  });

  it("trees grow upwards from their root, the same every time, the pine's pads flat", () => {
    for (const kind of ["pine", "cherry", "maple", "plum"] as const) {
      const { wood, pads } = growTree(kind, 5);
      expect(wood.length, kind).toBeGreaterThan(8);
      for (const g of wood) sound(g, kind);
      expect(pads.length, kind).toBeGreaterThan(8);
      for (const pad of pads) expect(pad.at.y, kind).toBeGreaterThan(0.2);
      expect(growTree(kind, 5).pads.map((pad) => pad.at.toArray())).toEqual(pads.map((pad) => pad.at.toArray()));
      // Bare, it shows the twigs its leaves hide.
      if (kind !== "pine") expect(growTree(kind, 5, 1, [0, 0], true).wood.length, kind).toBeGreaterThan(wood.length * 2);
    }
    const flat = (kind: "pine" | "cherry") => Math.max(...growTree(kind, 5).pads.map((pad) => pad.flat));
    expect(flat("pine")).toBeLessThan(flat("cherry"));
  });
});

describe("the shrine's shapes", () => {
  it("the buildings, with and without snow: sound normals (a zero one would blacken the picture)", () => {
    for (const snow of [0, 1]) {
      const works = new Joinery();
      const { height, lights } = pagoda(works, snow);
      expect(height).toBeGreaterThan(3.5);
      expect(lights).toHaveLength(5);
      torii(works, 1, snow);
      bridge(works, new Vector3(0, 0, 0), new Vector3(1.85, -0.2, 0), -1.5, snow);
      sound(works.build(), `buildings, snow ${snow}`);
    }
  });

  it("snow on a beam: whole or slid off in places, a normal everywhere", () => {
    for (const whole of [1, 0.62, 0.2]) sound(snowRidge(9, 0.06, 0.045, 0.1, 7, whole), `ridge ${whole}`);
  });
});

describe("the shrine's noise", () => {
  it("a hash of integers, the same everywhere, evenly spread", () => {
    const values = Array.from({ length: 4000 }, (_, i) => hash(i, i * 7 + 1, 3));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.03);
    const [a, b] = [sequence(9), sequence(9)];
    expect(Array.from({ length: 5 }, a)).toEqual(Array.from({ length: 5 }, b));
  });

  it("smooth from texel to texel, across its edges too: no blocks, no seam", () => {
    const n = 64;
    const cells = fractal(n, 1, 4, 3, 131);
    const at = (x: number, y: number) => cells[((y + n) % n) * n + ((x + n) % n)] as number;
    const steps: number[] = [];
    const seams: number[] = [];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        expect(at(x, y)).toBeGreaterThanOrEqual(0);
        expect(at(x, y)).toBeLessThanOrEqual(1);
        const jump = Math.max(Math.abs(at(x + 1, y) - at(x, y)), Math.abs(at(x, y + 1) - at(x, y)));
        (x === n - 1 || y === n - 1 ? seams : steps).push(jump);
      }
    expect(Math.max(...steps)).toBeLessThan(0.25);
    expect(Math.max(...seams)).toBeLessThanOrEqual(Math.max(...steps));
  });

  it("the mist's cube tiles on its three axes and uses its whole range", () => {
    const noise = createNoise();
    const { data, width: n } = noise.volume.image as { data: Uint8Array; width: number };
    const at = (x: number, y: number, z: number) => data[(((z + n) % n) * n + ((y + n) % n)) * n + ((x + n) % n)] as number;
    let within = 0;
    let across = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        within = Math.max(within, Math.abs(at(31, i, j) - at(32, i, j)), Math.abs(at(i, 31, j) - at(i, 32, j)));
        within = Math.max(within, Math.abs(at(i, j, 31) - at(i, j, 32)));
        across = Math.max(across, Math.abs(at(-1, i, j) - at(0, i, j)), Math.abs(at(i, -1, j) - at(i, 0, j)));
        across = Math.max(across, Math.abs(at(i, j, -1) - at(i, j, 0)));
      }
    expect(within).toBeLessThan(70);
    expect(across).toBeLessThan(70);
    expect(Math.min(...data.subarray(0, n * n * 8))).toBeLessThan(80);
    expect(Math.max(...data.subarray(0, n * n * 8))).toBeGreaterThan(170);
    noise.dispose();
  });
});

describe("the shrine's lamps", () => {
  /** A bay full of lamps, as many as there may be. */
  const field = () => {
    const rand = sequence(12);
    const lamps = new LampField();
    for (let i = 0; i < MAX_LAMPS; i++)
      lamps.add({
        at: { x: (rand() - 0.5) * 34, y: -0.6 + rand() * 2.4, z: (rand() - 0.5) * 22 },
        color: "#ffffff",
        power: 1,
        reach: 1.5 + rand() * 2,
        glow: i % 9 ? 0.6 + rand() * 0.8 : 0,
      });
    return lamps;
  };
  const eye = { x: 0, y: 16.8, z: 14.2 };
  const water = -0.62;

  it("their map lists every lamp whose light reaches a place, on the solid things and on the water", () => {
    const lamps = field();
    lamps.chart(eye, water);
    const rand = sequence(40);
    let reached = 0;
    let listed = 0;
    for (let k = 0; k < 3000; k++) {
      // Beyond the map's edges too (its last cells stand for what lies past them).
      const x = (rand() - 0.5) * 60;
      const z = (rand() - 0.5) * 40;
      const solid = new Set(lamps.listed(LISTS.solid, x, z));
      const wet = new Set(lamps.listed(LISTS.water, x, z));
      expect(solid.size).toBeLessThan(SLOTS);
      listed += solid.size;
      lamps.uniforms.uLampAt.value.forEach((at, i) => {
        const d = Math.hypot(at.x - x, at.z - z);
        if (d < at.w) {
          reached++;
          expect(solid.has(i), `lamp ${i} at ${x}, ${z}`).toBe(true);
        }
        if (d < at.w * WATER_REACH) expect(wet.has(i), `lamp ${i} on the water at ${x}, ${z}`).toBe(true);
      });
    }
    expect(reached).toBeGreaterThan(1000);
    // Few of them for nothing: the map is worth its texture.
    expect(listed).toBeLessThan(reached * 2.5);
    lamps.dispose();
  });

  it("their map lists every lamp whose glow in the mist a line of sight crosses", () => {
    const lamps = field();
    lamps.chart(eye, water);
    const rand = sequence(41);
    const ray = new Vector3();
    const to = new Vector3();
    let crossed = 0;
    for (let k = 0; k < 4000; k++) {
      const foot = { x: (rand() - 0.5) * 38, z: (rand() - 0.5) * 24 };
      ray.set(foot.x - eye.x, water - eye.y, foot.z - eye.z).normalize();
      const air = new Set(lamps.listed(LISTS.air, foot.x, foot.z));
      lamps.uniforms.uLampAt.value.forEach((at, i) => {
        const glow = (lamps.uniforms.uLampColor.value[i] as Vector4).w;
        to.set(at.x - eye.x, at.y - eye.y, at.z - eye.z);
        const away = Math.sqrt(Math.max(0, to.lengthSq() - to.dot(ray) ** 2));
        // (A hidden lamp has no glow: in no list, the shader would divide by its width.)
        if (!glow) expect(air.has(i)).toBe(false);
        else if (away < HALO * glow) {
          crossed++;
          expect(air.has(i), `lamp ${i} seen towards ${foot.x}, ${foot.z}`).toBe(true);
        }
      });
    }
    expect(crossed).toBeGreaterThan(1000);
    lamps.dispose();
  });

  it("no more than the arrays hold; one that is out, or moved away, leaves the map", () => {
    const lamps = field();
    expect(lamps.count).toBe(MAX_LAMPS);
    expect(lamps.add({ at: { x: 0, y: 0, z: 0 }, color: "#fff", power: 1, reach: 1 })).toBe(-1);
    const at = lamps.uniforms.uLampAt.value[5] as Vector4;
    const { x, z } = at;
    lamps.chart(eye, water);
    expect(lamps.listed(LISTS.solid, x, z)).toContain(5);
    lamps.shine(5, 0);
    lamps.chart(eye, water);
    expect(lamps.listed(LISTS.solid, x, z)).not.toContain(5);
    lamps.shine(5, 1);
    lamps.move(5, x + 12, 0, z);
    lamps.chart(eye, water);
    expect(lamps.listed(LISTS.solid, x, z)).not.toContain(5);
    // The number of a lamp that found no room: nothing happens.
    lamps.shine(-1, 1);
    lamps.move(-1, 0, 0, 0);
    lamps.clear();
    lamps.chart(eye, water);
    expect(lamps.listed(LISTS.solid, x + 12, z)).toEqual([]);
    lamps.dispose();
  });
});

describe("the shrine's life", () => {
  it("a loop around a rectangle: closed, its length its perimeter, its heading along the way", () => {
    const l = loop({ x0: -2, x1: 2, z0: -1, z1: 1 }, 0.5, 0.4);
    // The rectangle grown by 0.5, corners of radius 0.4: straight runs and four quarter circles.
    expect(l.length).toBeCloseTo(2 * (5 - 0.8) + 2 * (3 - 0.8) + 2 * Math.PI * 0.4, 6);
    const a = l.at(0);
    const b = l.at(l.length);
    expect([b.x, b.z]).toEqual([a.x, a.z]);
    for (let s = 0; s < l.length; s += 0.05) {
      const p = l.at(s);
      const q = l.at(s + 0.01);
      // Moving along the heading (0: +x, π/2: -z).
      expect((q.x - p.x) * Math.cos(p.heading) - (q.z - p.z) * Math.sin(p.heading)).toBeGreaterThan(0.009);
    }
  });

  it("the lantern ghost walks the walkway, never on the mats; it hops, then stops to look around", () => {
    for (const p of plans) {
      const walk = walkwayLoop(p);
      for (let s = 0; s < walk.length; s += 0.05) {
        const { x, z } = walk.at(s);
        // Outside the rim (the mats and piles are inside it) by more than the ghost's half width, on the deck.
        const outside = Math.max(p.rim.x0 - x, x - p.rim.x1, p.rim.z0 - z, z - p.rim.z1);
        const within = Math.min(x - p.stage.x0, p.stage.x1 - x, z - p.stage.z0, p.stage.z1 - z);
        expect(outside, `${x}, ${z}`).toBeGreaterThan(0.25);
        expect(within, `${x}, ${z}`).toBeGreaterThan(0.25);
      }
      let last = obakeAt(0, walk.length).s;
      let pauses = 0;
      for (let t = 0.02; t < 30; t += 0.02) {
        const step = obakeAt(t, walk.length);
        expect(Math.abs(step.s - last) < 0.1 || Math.abs(step.s - last) > walk.length - 0.1).toBe(true);
        if (step.pause) pauses++;
        last = step.s;
      }
      expect(pauses).toBeGreaterThan(0);
    }
  });

  it("flying things over the cards: rarely and briefly (the user's rule)", () => {
    expect(CROSS_FOR / CROSS_EVERY).toBeLessThan(0.15);
    expect(OVER_TABLE).toBeLessThanOrEqual(0.15);
    for (const p of plans) {
      // Petals, leaves, flakes: few pass over the table on their whole way (the wind carries them along +x).
      const drift = 1.6;
      const all = births(p, 600, drift);
      const over = all.filter(([x, z]) => x + drift > p.rim.x0 && x < p.rim.x1 && z > p.rim.z0 && z < p.rim.z1);
      expect(over.length / all.length).toBeLessThanOrEqual(OVER_TABLE + 0.01);
    }
  });

  it("the koi swim clear of the pillars, of the torii's legs, of the fire's rock", () => {
    for (const p of plans) {
      // A koi is 0.27 long, turned along its way: 0.14 to each side at most when it wanders off it.
      const near = KOI_RING[0] - 0.14;
      const far = KOI_RING[1] + 0.14;
      expect(near).toBeGreaterThan(0.1);
      const { torii: gate, fire, stage } = p;
      const leg = gate.x + (TORII.span / 2) * gate.size * Math.cos(gate.turn) + 0.52 * gate.size * Math.sin(gate.turn);
      expect(stage.x0 - leg - 0.085).toBeGreaterThan(far - 0.35);
      expect(stage.x0 - fire.x - 0.42).toBeGreaterThan(far);
    }
  });

  it("clouds over the moon: the moonlight between a clear sky and a cloud over it, slowly", () => {
    const samples = Array.from({ length: 2000 }, (_, i) => moonlight(i * 0.5));
    expect(Math.max(...samples)).toBeLessThanOrEqual(1);
    expect(Math.max(...samples)).toBeGreaterThan(0.98);
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(0.49);
    expect(Math.min(...samples)).toBeLessThan(0.6);
    for (let i = 1; i < samples.length; i++)
      expect(Math.abs((samples[i] as number) - (samples[i - 1] as number))).toBeLessThan(0.05);
  });

  it("the fireworks burst beside and beyond the stage, never over the battlefields", () => {
    for (const p of plans)
      for (const b of showBursts(p, 32)) {
        const reach = Math.max(...b.dirs.map((d) => d.length())) / DRAG;
        const outside = Math.max(p.rim.x0 - (b.center.x + reach), b.center.x - reach - p.rim.x1, p.rim.z0 - (b.center.z + reach));
        expect(outside, JSON.stringify(b.center)).toBeGreaterThan(0);
      }
  });
});
