/** 3D board effects (PLAN-AC): the beats shared with the sounds, how the cards act, how the magic flies, what the view does. */
import { Color, Texture } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AT_ONCE, beatsAt, entranceOf, leadOf, manaValue, weightOf } from "../../src/board/beats";
import { Lens, WAVES } from "../../src/board3d/fx/lens";
import { magics } from "../../src/board3d/fx/magic";
import { Marks } from "../../src/board3d/fx/marks";
import { type Act, arrive, condense, FLIPPED, flip, perform, REST, rear, reel, strike } from "../../src/board3d/fx/moves";
import { onEdge, Sprites } from "../../src/board3d/fx/sprites";
import { type Host, Stage } from "../../src/board3d/fx/stage";
import { headOf, Trails } from "../../src/board3d/fx/trails";

const card = (typeLine: string, manaCost?: string, basePower?: number) =>
  ({ typeLine, ...(manaCost ? { manaCost } : {}), ...(basePower ? { basePower } : {}) }) as Parameters<typeof weightOf>[0];

describe("beats", () => {
  it("a card weighs by its cost or its strength, a legend more", () => {
    expect([manaValue("{2}{G}{U}"), manaValue("{X}{R}"), manaValue("{2/W}"), manaValue(undefined)]).toEqual([4, 1, 2, 0]);
    const [small, big, legend] = [
      weightOf(card("Creature", "{G}", 1)),
      weightOf(card("Creature", "{4}{R}{R}", 5)),
      weightOf(card("Legendary Creature", "{4}{R}{R}", 5)),
    ];
    expect(small).toBeLessThan(big);
    expect(big).toBeLessThan(legend);
    expect(legend).toBeLessThanOrEqual(1);
  });

  it("each kind of permanent comes its own way", () => {
    expect(
      ["Artifact Creature — Golem", "Land Creature", "Basic Land — Forest", "Enchantment — Aura", "Artifact"].map(entranceOf),
    ).toEqual(["slam", "slam", "drop", "drift", "slam"]);
    expect(entranceOf("Legendary Planeswalker — Jace")).toBe("descend");
  });

  it("the beats run faster with the game; none on the DOM board", () => {
    const land = card("Basic Land — Forest");
    expect(beatsAt(5).landing(land)).toBeCloseTo(beatsAt(1).landing(land) / 5);
    expect(AT_ONCE.landing(land)).toBe(0);
    const blow = (combat: boolean) =>
      [{ type: "damage", sourceDefId: "x", target: "a", amount: 1, combat }] as Parameters<typeof leadOf>[0];
    expect([leadOf(blow(true), beatsAt(1)), leadOf(blow(false), beatsAt(1))]).toEqual([0.2, 0]);
  });
});

describe("the cards act", () => {
  const from = { x: 6, y: 1, z: 3, pitch: 0.7, scale: 1.3 };
  /** An act never jumps: neither from a picture to the next, nor as it ends. */
  const smooth = (act: Act, start = true) => {
    let last = start ? REST : act.at(0);
    for (let t = 0; t <= act.life + 1e-9; t += 1 / 240) {
      const o = act.at(Math.min(t, act.life));
      expect(Math.hypot(o.x - last.x, o.y - last.y, o.z - last.z)).toBeLessThan(0.45);
      last = o;
    }
    expect(Math.hypot(last.x, last.y, last.z)).toBeLessThan(0.02);
    expect(last.scale).toBeCloseTo(1, 1);
  };

  it("a card arrives from where it was and is down when its landing sounds", () => {
    for (const how of ["slam", "drift", "drop"] as const) {
      const act = arrive(from, 0.6, how, 0.8);
      expect(act.at(0)).toMatchObject({ x: 6, z: 3 });
      expect(act.at(0).scale).toBeCloseTo(1.3);
      const down = act.at(0.6);
      expect(Math.hypot(down.x, down.y, down.z)).toBeLessThan(0.01);
      smooth(act, false);
    }
  });

  it("a fighter reaches what it strikes at its beat, then goes home; the others too", () => {
    const act = strike(3, -4, 0.2, 0.8);
    const blow = act.at(0.2);
    expect(blow.x).toBeCloseTo(2.4, 1);
    expect(blow.z).toBeCloseTo(-3.2, 1);
    smooth(act);
    smooth(rear());
    smooth(reel(1, 0, 1));
    smooth(condense(0.5), false);
  });

  it("a card turning over has its back up when its face changes", () => {
    const act = flip(0.6);
    expect(Math.cos(act.at(0.6 * FLIPPED).roll)).toBeCloseTo(-1);
    expect(Math.cos(act.at(0.6).roll)).toBeCloseTo(1);
  });

  it("acts add up, each in its time; none left: the card is at its place", () => {
    const acts = [
      { start: 1, act: rear() },
      { start: 1.1, act: reel(1, 0, 0.5) },
    ];
    expect(perform(acts, 0.9)).toBeNull();
    const [a, b] = [rear().at(0.2), reel(1, 0, 0.5).at(0.1)];
    expect(perform(acts, 1.2)?.y).toBeCloseTo(a.y + b.y);
    expect(perform(acts, 9)).toBeNull();
  });
});

describe("the magic", () => {
  it("each color has its own; colorless for none, three at most", () => {
    expect(magics(["R"])[0]?.trail).toBe("fire");
    expect(magics([])).toEqual(magics(["C"]));
    expect(magics(["W", "W", "U", "B", "R"])).toHaveLength(3);
  });

  it("its head leaves from its caster and gets to its target, over the table", () => {
    const way = { from: { x: 0, y: 0.5, z: 3 }, to: { x: 4, y: 0.2, z: -3 } };
    expect(headOf(way, 0)).toEqual(way.from);
    const end = headOf(way, 1);
    expect([end.x, end.y, end.z].map((v) => +v.toFixed(6))).toEqual([4, 0.2, -3]);
    expect(headOf(way, 0.6).y).toBeGreaterThan(0.5);
  });

  it("dust comes out from under a card's edges", () => {
    for (let i = 0; i < 40; i++) {
      const p = onEdge({ w: 1, h: 1.2 }, i / 40);
      expect(Math.max(Math.abs(p.x) / 0.5, Math.abs(p.z) / 0.6)).toBeCloseTo(1);
    }
  });
});

describe("the view", () => {
  it("is shaken by a blow, less and less, then still", () => {
    const lens = new Lens();
    lens.shake(0, 0.01, 1, 0);
    const far = (t: number) => Math.hypot(lens.offset(t)?.x ?? 0, lens.offset(t)?.y ?? 0);
    expect(far(0)).toBeGreaterThan(0.005);
    expect(far(0.35)).toBeLessThan(0.001);
    expect(lens.offset(0.5)).toBeNull();
  });

  it("bends in a wave that grows and fades, from nothing", () => {
    const lens = new Lens();
    for (let i = 0; i < 4; i++) lens.wave(0.5, 0.5, 0, 0.01);
    expect(lens.waves(0)).toHaveLength(WAVES);
    expect(lens.waves(0)[0]?.strength).toBe(0);
    const [early, late] = [lens.waves(0.1)[0], lens.waves(0.4)[0]];
    expect(late?.radius).toBeGreaterThan(early?.radius ?? 0);
    expect(late?.strength).toBeLessThan(early?.strength ?? 0);
    expect(lens.waves(1)).toEqual([]);
  });
});

describe("the stage", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it("an effect plays at its time, however long ago the last picture was drawn (at rest)", () => {
    // (Its textures are drawn on canvases: none here, whatever is asked of them does nothing.)
    const pen: unknown = new Proxy(() => pen, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
    const seat = { x: 0, z: 0, w: 10, h: 4, mine: true };
    const host = {
      card: () => undefined,
      now: () => undefined,
      stack: () => undefined,
      pile: () => undefined,
    } as unknown as Host;
    const stage = new Stage({ ...host, seat: () => seat, screen: () => ({ x: 0.75, y: 0.5 }), pulse: () => {} }, 1);
    const seen: number[] = [];
    // Asked for 0.09 s after the last picture, for 0.2 s later: pictures every 0.01 s from then on.
    stage.play([{ kind: "sweep", player: "p1", delay: 0.2 }], 0.09);
    stage.step(0.1, () => seen.push(0));
    for (let i = 1; i < 40; i++) stage.step(0.01, () => seen.push(i * 0.01));
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBeGreaterThan(0.17);
    expect(seen[0]).toBeLessThan(0.21);
    // The side its sound comes from: half way to the right.
    expect(stage.side({ player: "p1" })).toBeCloseTo(0.5);
    expect(stage.side({ uid: "nowhere" })).toBe(0);
  });
});

describe("the reserves", () => {
  it("what is over stays over when the clock goes back to 0", () => {
    const clock = { value: 4 };
    const gain = { value: 1 };
    const unit = { value: 1 };
    const [a, b] = [new Color("#ff0000"), new Color("#00ff00")] as const;
    const at = { x: 0, y: 0.1, z: 0 };
    const marks = new Marks(new Texture(), new Texture(), clock, gain, unit);
    const trails = new Trails(new Texture(), clock, gain, unit);
    const sprites = new Sprites(new Texture(), clock, gain, unit);
    marks.put({ kind: "shock", at, size: 1, life: 1, colors: [a, b] });
    trails.let({ kind: "fire", from: at, to: { ...at, z: 3 }, flight: 0.4, fade: 0.2, width: 0.2, colors: [a, b] });
    sprites.throw({ at, count: 12, shape: "spark", colors: [a], speed: [1, 2], up: 0.5, life: [0.4, 0.9], size: [0.05, 0.1] });
    const reserves = [marks, trails, sprites];
    expect(reserves.map((r) => r.step())).toEqual([true, true, true]);
    clock.value = 5.5;
    expect(reserves.map((r) => r.step())).toEqual([false, false, false]);
    clock.value = 0;
    expect(reserves.map((r) => r.step())).toEqual([false, false, false]);
    for (const r of reserves) r.dispose();
  });
});
