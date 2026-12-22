/**
 * What fills the tavern's hall (PLAN-AB), area by area: the bar and the adventurers' round table on the right, the fire's
 * corner on the left (the dragon's rug, the old mage's armchair), the long tables beyond, the regulars who lean on the
 * great table's far edge to watch the game, and what stands in the table's own margins. An area is one mesh of painted
 * works and one of folk; each is also what the flames near it cast the shadows of (`shadows.ts`).
 */
import { Matrix4, Vector3 } from "three";
import { Joinery } from "../common/kit";
import { hash } from "../common/noise";
import type { Season } from "../diorama";
import { openBar } from "./bar";
import { type Candles, candelabrum, wax } from "./candles";
import { type Arm, Crowd, type Person } from "./folk";
import { armchair, around, bench, lampPost, longTable, plate, roundTable, stand, stool, stores } from "./furniture";
import { mantelEdge } from "./hearth";
import { ball, block, cloth, PAINTS, paint, post, tankard, turned } from "./kit";
import { FLOOR, from, GROWN, RUG, type Spot, type TavernPlan, TOP } from "./plan";
import { dressFor, garland, wreath } from "./seasons";
import type { Vent } from "./wonders";

export interface Area {
  works: Joinery;
  folk: Crowd;
}

export interface Hall {
  areas: Area[];
  /** Where smoke or steam rises: a pipe, a pot (and how much). */
  vents: Vent[];
  /** Over the round table: the young mage's trick. */
  trick: Vector3;
}

const mug = (x: number, y: number, z: number, does: Arm["does"] = "drink"): Arm => ({ to: [x, y, z], does, holds: "mug" });
const rest = (x: number, y: number, z: number): Arm => ({ to: [x, y, z] });

/** Those who watch the game, their hands on the table's far edge; `dx`: along it, from the middle. */
const WATCHERS: (Omit<Person, "x" | "z" | "turn" | "y"> & { dx: number; turned?: number })[] = [
  // To the left: a dwarf who sings, a widow in blue, an orc, an elf, a halfling on tiptoe.
  {
    dx: -7.35,
    turned: 0.35,
    size: 0.86,
    girth: 1.3,
    dress: "#3d5a2a",
    trim: "#8a6a2a",
    beard: "#a8481c",
    hair: "#a8481c",
    hat: "horned",
    left: rest(0.24, 0.94, 0.24),
    right: mug(-0.22, 1.0, 0.22, "toast"),
    body: "sing",
  },
  {
    dx: -6.75,
    turned: 0.2,
    size: 0.96,
    dress: "#27406e",
    trim: "#c9b27a",
    hair: "#5e3417",
    hat: "bun",
    left: rest(0.2, 0.85, 0.27),
    right: rest(-0.16, 0.85, 0.3),
    body: "lean",
  },
  {
    dx: -6.05,
    size: 1.14,
    girth: 1.35,
    dress: "#5a3a20",
    trim: "#2a1a10",
    head: "orc",
    skin: "#56743a",
    hair: "#15110e",
    hat: "none",
    left: rest(0.26, 0.76, 0.26),
    right: mug(-0.2, 0.78, 0.3),
    body: "lean",
  },
  {
    dx: -5.4,
    turned: -0.15,
    size: 0.98,
    girth: 0.9,
    dress: "#2f5d46",
    trim: "#b8c4a0",
    ears: true,
    hair: "#d8c078",
    hat: "none",
    cape: "#22402f",
    left: { to: [0.16, 0.92, 0.26], does: "talk" },
    right: rest(-0.17, 0.83, 0.28),
    body: "lean",
  },
  {
    dx: -4.85,
    size: 0.7,
    girth: 1.15,
    dress: "#a86a24",
    trim: "#5a2418",
    hair: "#8a5226",
    hat: "none",
    left: rest(0.17, 1.17, 0.18),
    right: rest(-0.17, 1.17, 0.18),
    body: "still",
  },
  // To the right: a knight, a mage and her staff, two friends who sing, a hooded one who never speaks.
  {
    dx: 3.95,
    turned: -0.1,
    size: 1.05,
    dress: "#6a1c1c",
    trim: "#8a8a88",
    armor: true,
    hat: "helm",
    cape: "#7a1a1a",
    left: rest(0.08, 0.86, 0.24),
    right: rest(-0.08, 0.88, 0.24),
    body: "still",
  },
  {
    dx: 4.7,
    turned: -0.2,
    size: 1.0,
    dress: "#4a2c74",
    trim: "#caa24a",
    hair: "#c8c8cc",
    hat: "mage",
    hatDye: "#4a2c74",
    robe: true,
    left: rest(0.2, 0.84, 0.27),
    right: { to: [-0.24, 0.9, 0.12], holds: "staff" },
    body: "still",
  },
  {
    dx: 5.45,
    turned: -0.25,
    size: 1.02,
    girth: 1.2,
    dress: "#8a5a1e",
    trim: "#e0d0a8",
    hair: "#2a180c",
    beard: "#2a180c",
    hat: "cap",
    hatDye: "#7a2318",
    left: rest(0.26, 0.95, 0.12),
    right: mug(-0.22, 1.02, 0.22, "toast"),
    body: "sing",
  },
  {
    dx: 5.95,
    turned: -0.3,
    size: 0.95,
    dress: "#9a3524",
    trim: "#e0d0a8",
    hair: "#b8641e",
    hat: "kerchief",
    hatDye: "#d0b060",
    left: mug(0.22, 1.02, 0.22, "toast"),
    right: rest(-0.26, 0.95, 0.12),
    body: "sing",
  },
  {
    dx: 6.85,
    turned: -0.45,
    size: 1.03,
    dress: "#1c1a22",
    trim: "#3a3644",
    hat: "hood",
    hatDye: "#1c1a22",
    cape: "#1c1a22",
    robe: true,
    left: rest(0.18, 0.8, 0.28),
    right: rest(-0.18, 0.8, 0.28),
    body: "lean",
  },
];

/** The adventurers of the round table, by where they sit around it (from the near side towards the right). */
const PARTY: (Omit<Person, "x" | "z" | "turn" | "y"> & { at: number })[] = [
  {
    at: 0.55,
    size: 0.86,
    girth: 1.35,
    dress: "#7a4a1c",
    trim: "#c08a34",
    beard: "#c9b18a",
    hair: "#c9b18a",
    hat: "helm",
    sit: true,
    left: { to: [0.12, 0.72, 0.34], holds: "cards" },
    right: mug(-0.2, 0.72, 0.34),
  },
  {
    at: 2.5,
    size: 1.02,
    dress: "#2c4a7a",
    trim: "#d8d8e0",
    hair: "#e8e0d0",
    hat: "mage",
    hatDye: "#23407a",
    robe: true,
    sit: true,
    left: rest(0.18, 0.66, 0.36),
    right: { to: [-0.13, 0.86, 0.34], does: "conjure", holds: "spark" },
  },
  {
    at: 3.42,
    size: 1.04,
    dress: "#25503a",
    trim: "#a8b890",
    ears: true,
    hair: "#6a3a18",
    hat: "hood",
    hatDye: "#1d4030",
    cape: "#1d4030",
    sit: true,
    left: { to: [0.1, 0.7, 0.34], holds: "cards" },
    right: { to: [-0.17, 0.7, 0.32], does: "talk" },
  },
  {
    at: 4.4,
    size: 1.12,
    girth: 1.15,
    dress: "#7a1c1c",
    trim: "#b0b0b0",
    armor: true,
    hair: "#3a2010",
    beard: "#3a2010",
    hat: "none",
    sit: true,
    left: rest(0.2, 0.62, 0.32),
    right: mug(-0.16, 0.66, 0.34),
  },
  {
    at: 5.42,
    size: 0.96,
    dress: "#6a2a5a",
    trim: "#d8b050",
    hair: "#1c120c",
    hat: "plume",
    hatDye: "#3c1836",
    cape: "#3c1836",
    sit: true,
    left: { to: [0.14, 0.72, 0.34], holds: "cards" },
    right: { to: [-0.2, 0.74, 0.3], does: "talk" },
  },
];

const DYES = ["#5a3a20", "#7a2a1c", "#2a4a6a", "#3c5a2c", "#6a5a2a", "#4a2a4a", "#8a5a2a", "#2c2c34"] as const;
const HAIRS = ["#2a180c", "#5e3417", "#a8481c", "#c9a86a", "#8a8a88", "#15110e"] as const;
const pick = <T>(list: readonly T[], n: number, k: number): T => list[Math.floor(hash(n, k, 71) * list.length)] as T;

/** Someone of the crowd, drawn by lot. */
function somebody(n: number, at: { x: number; z: number; turn: number; y: number }, sit: boolean): Person {
  const k = hash(n, 1, 71);
  const small = k < 0.2;
  return {
    ...at,
    size: small ? 0.84 : 0.95 + 0.13 * hash(n, 2, 71),
    girth: small ? 1.3 : 0.92 + 0.35 * hash(n, 3, 71) ** 2,
    dress: pick(DYES, n, 4),
    trim: pick(DYES, n, 5),
    hair: pick(HAIRS, n, 6),
    ...(small || hash(n, 7, 71) > 0.62 ? { beard: pick(HAIRS, n, 6) } : {}),
    hat: pick(["none", "cap", "hood", "kerchief", "none", "bun", "helm", "horned"] as const, n, 8),
    ...(hash(n, 9, 71) > 0.86 ? { head: "orc" as const, skin: "#5d7a3e" } : {}),
    ears: hash(n, 10, 71) > 0.8,
    sit,
    left: hash(n, 11, 71) > 0.5 ? { to: [0.17, 0.7, 0.33], does: "talk" } : rest(0.17, 0.68, 0.34),
    right: hash(n, 12, 71) > 0.3 ? mug(-0.15, 0.7, 0.34, hash(n, 13, 71) > 0.6 ? "toast" : "drink") : rest(-0.17, 0.68, 0.34),
    body: hash(n, 14, 71) > 0.55 ? "sing" : "still",
  };
}

const area = (): Area => ({ works: new Joinery(), folk: new Crowd() });

/** The fire's corner: the rug and what lies on it, the old mage in the armchair, the two who come to warm up. */
function fireside(plan: TavernPlan, candles: Candles, vents: Hall["vents"], season: Season): Area {
  const a = area();
  const { works: w, folk } = a;
  const { dragon, armchair: chair, table } = plan;

  // The fringe of the dragon's rug (the floor weaves the rug itself: `floor.ts`); its hoard, not much of one yet.
  const rug = new Joinery();
  for (let i = 0; i < 120; i++) {
    const t = (i / 120) * Math.PI * 2;
    rug.box(
      cloth("#8a744a"),
      [0.018, 0.008, 0.075],
      [Math.sin(t) * 1.075 * RUG.x, 0.006, Math.cos(t) * 1.075 * RUG.z],
      [0, t + 0.2 * (hash(i, 81) - 0.5), 0],
    );
  }
  for (let i = 0; i < 34; i++) {
    const t = 0.9 + (hash(i, 82) - 0.5) * 1.5;
    const d = 0.93 + 0.2 * (hash(i, 83) - 0.5);
    turned(
      rug,
      PAINTS.gold,
      [
        [0, 0],
        [0.026, 0],
        [0.026, 0.008],
        [0, 0.008],
      ],
      [Math.sin(t) * d * RUG.x, 0.004 + 0.008 * (i % 3), Math.cos(t) * d * RUG.z],
      7,
      [0.3 * (hash(i, 84) - 0.5), 0, 0.3 * (hash(i, 85) - 0.5)],
    );
  }
  turned(
    rug,
    PAINTS.gold,
    [
      [0.05, 0],
      [0.02, 0.02],
      [0.014, 0.07],
      [0.045, 0.1],
      [0.055, 0.17],
      [0.048, 0.17],
      [0.036, 0.11],
    ],
    [Math.sin(1.35) * 1.05, 0.002, Math.cos(1.35) * 0.9],
    10,
  );
  stand(w, rug, { ...dragon, turn: dragon.turn });

  garland(w, mantelEdge(plan), season, 0.15, 2);

  // The old mage, his pipe, his books, his candle.
  armchair(w, chair);
  const books = new Joinery();
  [
    ["#5a1c1c", 0.3, 0.2],
    ["#1f3a2c", 0.27, -0.3],
    ["#23304e", 0.29, 0.5],
    ["#6a4a1c", 0.24, 0.1],
  ].forEach(([dye, long, turn], i) => {
    block(books, cloth(dye as string), [long as number, 0.055, 0.2], [0, 0.03 + i * 0.058, 0], [0, turn as number, 0]);
    block(
      books,
      PAINTS.parchment,
      [(long as number) - 0.012, 0.042, 0.205],
      [0.004, 0.03 + i * 0.058, 0.002],
      [0, turn as number, 0],
    );
  });
  turned(
    books,
    PAINTS.brass,
    [
      [0, 0],
      [0.07, 0.004],
      [0.075, 0.018],
      [0, 0.018],
    ],
    [0, 0.232, 0],
    10,
  );
  const wick = wax(books, [0, 0.245, 0], 0.17, 0.034, 12);
  const pile = { ...from(chair, -0.72, 0.3), turn: 0.4 };
  const at = stand(w, books, pile);
  candles.light(at(wick.x, wick.y, wick.z), 0.12, { power: 0.62, reach: 2.4, glow: 0.4 });
  folk.add({
    ...from(chair, 0, 0.04),
    turn: chair.turn,
    y: FLOOR - 0.01,
    size: 1.0,
    girth: 1.05,
    sit: true,
    dress: "#3a4a6a",
    trim: "#c8c8d0",
    hair: "#e8e4dc",
    beard: "#e8e4dc",
    hat: "mage",
    hatDye: "#2c3a58",
    robe: true,
    left: rest(0.33, 0.62, 0.2),
    right: { to: [-0.12, 0.8, 0.24], holds: "pipe" },
  });
  const bowl = from(chair, -0.12 * GROWN, 0.28 * GROWN);
  vents.push({ at: new Vector3(bowl.x, FLOOR + 0.86 * GROWN, bowl.z), size: 0.5 });

  // Two at the great table's edge, their backs to the fire: their shadows fall across the game.
  folk.add({
    ...atTable({ left: rest(0.18, 0.85, 0.27), right: { to: [-0.16, 0.9, 0.26], does: "talk" } }),
    x: table.x0 - 0.22,
    z: plan.rim.z0 + 3.5,
    turn: Math.PI / 2 - 0.1,
    y: FLOOR,
    size: 0.98,
    dress: "#6a4a1c",
    trim: "#2c1a10",
    hair: "#3a2010",
    hat: "plume",
    hatDye: "#28402c",
    cape: "#28402c",
    body: "lean",
  });
  // The cauldron's cook.
  const cook = from(plan.hearth, 1.35, 0.85);
  folk.add({
    ...cook,
    turn: plan.hearth.turn + 2.6,
    y: FLOOR,
    size: 0.93,
    girth: 1.3,
    dress: "#7a6a4a",
    apron: true,
    hair: "#8a3a18",
    hat: "kerchief",
    hatDye: "#c9b48c",
    left: rest(0.2, 0.66, 0.2),
    right: { to: [-0.1, 0.74, 0.3], does: "wipe", holds: "rag" },
  });
  stores(w, { x: table.x0 - 0.95, z: plan.rim.z0 + 10.9, turn: 0.5 }, "crates");
  return a;
}

/** The bar and its people. */
function barroom(plan: TavernPlan, candles: Candles, season: Season): Area {
  const a = area();
  const { bar } = plan;
  openBar({ plan, works: a.works, candles, season });
  const at = (across: number, out: number, turn: number) => ({
    ...from(bar, across * GROWN, out * GROWN),
    turn: bar.turn + turn,
    y: FLOOR,
  });
  const { folk } = a;
  // The innkeeper polishes a tankard; a girl of the house comes with her tray.
  folk.add({
    ...at(-0.25, -0.66, 0),
    size: 1.06,
    girth: 1.45,
    dress: "#c9b48c",
    trim: "#5a2a18",
    apron: true,
    hair: "none",
    beard: "#6a3a1a",
    hat: "none",
    left: { to: [0.08, 0.86, 0.3], holds: "pewter" },
    right: { to: [-0.05, 0.9, 0.3], does: "wipe", holds: "rag" },
  });
  folk.add({
    ...at(1.02, -0.62, -0.5),
    size: 0.96,
    dress: "#2f5d46",
    trim: "#e0d0a8",
    apron: true,
    hair: "#c07a2a",
    hat: "bun",
    left: { to: [0.2, 0.95, 0.22], does: "talk" },
    right: rest(-0.18, 0.74, 0.26),
  });
  folk.add({
    ...at(0.3, 1.75, 0.9),
    size: 0.97,
    dress: "#7a2a2a",
    trim: "#e0d0a8",
    apron: true,
    hair: "#3a1c0c",
    hat: "kerchief",
    hatDye: "#e0d0a8",
    robe: true,
    left: { to: [0.16, 0.98, 0.24], holds: "tray" },
    right: rest(-0.24, 0.62, 0.1),
  });
  // On the stools, their backs to us; the minotaur stands: no stool would bear him.
  const seat = 0.23 + 0.42;
  [-1.2, -0.45, 1.3].forEach((x, i) => {
    folk.add({ ...somebody(40 + i * 3, { ...at(x, seat, Math.PI + 0.25 * (hash(i, 86) - 0.5)), y: FLOOR + 0.05 }, true) });
  });
  folk.add({
    ...at(0.42, seat + 0.06, Math.PI - 0.35),
    size: 1.42,
    girth: 1.35,
    head: "bull",
    hair: "#5a3520",
    skin: "#5a3520",
    dress: "#3c2a1c",
    trim: "#8a6a2a",
    left: rest(0.2, 0.62, 0.24),
    right: mug(-0.2, 0.6, 0.27),
  });
  return a;
}

/** The round table, the bard on his cask, stores in the corner. */
function party(plan: TavernPlan, candles: Candles): Area {
  const a = area();
  const { works: w, folk } = a;
  roundTable(w, plan.round, candles);
  const seats = around(
    plan.round,
    1.12,
    PARTY.map((p) => p.at),
  );
  PARTY.forEach((p, i) => {
    const s = seats[i] as Spot;
    const seat = new Joinery();
    stool(seat, 0, 0, 0);
    stand(w, seat, s);
    folk.add({ ...p, ...s, y: FLOOR });
  });
  const { bard } = plan;
  // The bard on his cask, his hat before him.
  const seat = new Joinery();
  turned(
    seat,
    PAINTS.oak,
    [
      [0.19, 0],
      [0.23, 0.12],
      [0.235, 0.2],
      [0.23, 0.28],
      [0.19, 0.4],
      [0, 0.4],
    ],
    [0, 0, 0],
    14,
  );
  for (const y of [0.06, 0.33])
    turned(
      seat,
      PAINTS.iron,
      [
        [0.214, y - 0.02],
        [0.228, y - 0.02],
        [0.23, y + 0.02],
        [0.214, y + 0.02],
      ],
      [0, 0, 0],
      14,
    );
  stand(w, seat, bard);
  folk.add({
    ...bard,
    y: FLOOR + 0.02,
    size: 0.98,
    dress: "#a8371f",
    trim: "#e0c060",
    legs: "#2c4a3a",
    hair: "#c08a3a",
    hat: "plume",
    hatDye: "#1f5a4a",
    sit: true,
    left: { to: [0.3, 0.74, 0.2], holds: "lute" },
    right: { to: [-0.06, 0.6, 0.2], does: "strum" },
    body: "sing",
  });
  lampPost(w, candles, { ...from(bard, -0.5, -0.8), turn: 0.35 }, 1.42, { power: 1.6, reach: 3.6, glow: 0.6 });
  stores(w, { x: plan.table.x1 + 0.95, z: plan.rim.z0 + 12.5, turn: -0.5 }, "casks");
  return a;
}

/** Beyond the great table: the long tables, supper, everyone who came for it. */
function beyond(plan: TavernPlan, candles: Candles): Area[] {
  const z = plan.table.z0 - 2.15;
  const mid = (plan.rim.x0 + plan.rim.x1) / 2;
  return [-1, 1].map((side) => {
    const x = mid + side * 4.5;
    const a = area();
    const { works, folk } = a;
    const w = new Joinery();
    const spot: Spot = { x, z, turn: 0 };
    const long = 4.4;
    const seated = (n: number, dx: number, dz: number, turn: number) =>
      folk.add(somebody(n, { x: x + dx * GROWN, z: z + dz * GROWN, turn, y: FLOOR - 0.01 }, true));
    longTable(w, long, 0.72, [0, 0, 0]);
    bench(w, long - 0.3, [0, 0, -0.62]);
    bench(w, long - 0.3, [0, 0, 0.62]);
    const top = 0.622;
    for (let i = 0; i < 5; i++) {
      const px = -long / 2 + 0.5 + i * 0.84;
      if (hash(i, side + 2, 91) < 0.85) seated(60 + i + (side + 1) * 10, px, -0.6, 0.35 * (hash(i, side + 2, 92) - 0.5));
      if (hash(i, side + 2, 93) < 0.6) seated(90 + i + (side + 1) * 10, px + 0.25, 0.62, Math.PI);
      if (hash(i, side + 2, 94) < 0.7) plate(w, [px + 0.18, top, -0.12 + 0.2 * hash(i, 95)], i + side * 7 + 20);
      if (hash(i, side + 2, 96) < 0.6) tankard(w, [px - 0.12, top, 0.16], 0.16, i * 2.1, i % 3 === 0);
    }
    const cups = candelabrum(w, [side * 0.5, top, 0], 0.5, 4, 0.4);
    const lit = cups.map((c, i) => wax(w, [c.x, c.y, c.z], 0.12, 0.022, i + 30));
    const at = stand(works, w, spot);
    for (const f of lit) candles.light(at(f.x, f.y, f.z), 0.12);
    candles.lamp(at(side * 0.5, top + 0.72, 0), { power: 1.5, reach: 3.9, glow: 0.6 });
    return a;
  });
}

/** In the great table's margins: the candelabra at its far corners, candles, what the players and the watchers left. */
function margins(plan: TavernPlan, candles: Candles, season: Season): Area {
  const { table: t, rim } = plan;
  const a = area();
  const { works: w } = a;
  for (const [side, x] of [
    [-1, t.x0 + 0.42],
    [1, t.x1 - 0.42],
  ] as const) {
    const cups = candelabrum(w, [x, TOP, t.z0 + 0.46], 0.95, 5, 0.3 * side);
    wreath(w, new Vector3(x, TOP, t.z0 + 0.46), 0.25, season, side + 3);
    const lit = cups.map((c, i) => wax(w, [c.x, c.y, c.z], i ? 0.2 : 0.26, 0.036, i + (side + 1) * 9));
    for (const f of lit) candles.light(f, 0.15);
    // Three lamps for its six flames: its shadows are doubled, as they are by candlelight.
    for (const k of [0, 2, 4]) {
      const f = lit[k] as Vector3;
      candles.lamp(new Vector3(f.x, f.y + 0.09, f.z), { power: 0.95, reach: 4.6, glow: k ? 0.3 : 0.75 });
    }
  }
  const stick = (
    x: number,
    z: number,
    tall: number,
    seed: number,
    glow: { power: number; reach: number; glow: number } | null,
  ) => {
    turned(
      w,
      PAINTS.brass,
      [
        [0, 0],
        [0.1, 0.004],
        [0.11, 0.02],
        [0.03, 0.035],
        [0.022, 0.09],
        [0.05, 0.11],
        [0.052, 0.125],
        [0, 0.125],
      ],
      [x, TOP, z],
      11,
    );
    const f = wax(w, [x, TOP + 0.12, z], tall, 0.036, seed);
    candles.light(f, 0.135, glow ?? undefined);
  };
  const soft = { power: 0.6, reach: 2.6, glow: 0.38 };
  // Before the watchers, for their faces.
  stick((rim.x0 + rim.x1) / 2 - 5.75, t.z0 + 0.34, 0.24, 45, soft);
  stick((rim.x0 + rim.x1) / 2 + 5.05, t.z0 + 0.34, 0.2, 46, soft);
  stick(t.x0 + 0.27, rim.z0 + 4.15, 0.2, 41, soft);
  stick(t.x0 + 0.36, rim.z0 + 8.9, 0.14, 42, soft);
  stick(t.x1 - 0.27, rim.z0 + 3.9, 0.17, 43, soft);
  stick(t.x1 - 0.34, rim.z0 + 8.6, 0.22, 44, soft);
  // Tankards, a plate, coins, dice, a dagger left standing in the wood.
  for (const [x, z, s, m] of [
    [t.x0 + 0.3, rim.z0 + 5.0, 0.2, false],
    [t.x0 + 0.24, rim.z0 + 7.0, 0.19, true],
    [t.x1 - 0.3, rim.z0 + 4.9, 0.2, true],
    [t.x1 - 0.25, rim.z0 + 6.9, 0.2, false],
    [rim.x0 + 1.5, t.z0 + 0.42, 0.2, false],
    [rim.x1 - 3.3, t.z0 + 0.36, 0.2, false],
    [rim.x1 - 1.9, t.z0 + 0.4, 0.19, true],
  ] as const)
    tankard(w, [x, TOP, z], s, x * 3 + z, m);
  plate(w, [rim.x0 + 3.15, TOP, t.z0 + 0.42], 3);
  plate(w, [rim.x1 - 2.55, TOP, t.z0 + 0.44], 8);
  for (let i = 0; i < 9; i++)
    turned(
      w,
      i % 4 ? PAINTS.gold : PAINTS.pewter,
      [
        [0, 0],
        [0.036, 0],
        [0.036, 0.01],
        [0, 0.01],
      ],
      [t.x0 + 0.24 + 0.22 * hash(i, 87), TOP + 0.001 + 0.0105 * (i % 2), rim.z0 + 6.2 + 0.24 * hash(i, 88)],
      9,
    );
  for (const [x, z, y] of [
    [t.x1 - 0.36, rim.z0 + 5.7, 0.4],
    [t.x1 - 0.2, rim.z0 + 5.85, 1.1],
  ] as const) {
    w.box(PAINTS.bone, [0.07, 0.07, 0.07], [x, TOP + 0.035, z], [0, y, 0]);
    for (const [dx, dz] of [
      [-0.018, -0.018],
      [0.018, 0.018],
      [0, 0],
    ] as const)
      ball(w, PAINTS.black, 0.007, [x + dx, TOP + 0.07, z + dz], [1, 0.4, 1], undefined, 5);
  }
  const dagger = new Joinery();
  dagger.box(PAINTS.pewter, [0.045, 0.3, 0.01], [0, 0.13, 0]);
  dagger.box(PAINTS.brass, [0.14, 0.022, 0.024], [0, 0.285, 0]);
  post(dagger, paint("#3a1c10", 0.6), 0.014, 0.016, 0.12, [0, 0.355, 0], undefined, 7);
  ball(dagger, PAINTS.brass, 0.02, [0, 0.425, 0], undefined, undefined, 6);
  w.take(
    dagger,
    new Matrix4()
      .makeRotationZ(-0.16)
      .premultiply(new Matrix4().makeRotationY(0.7))
      .setPosition(t.x0 + 0.34, TOP, rim.z0 + 7.75),
  );
  return a;
}

/** Someone standing at the great table, which does not grow with them: their hands come down to its edge. */
function atTable<P extends Pick<Person, "left" | "right">>(p: P): P {
  const down = (a: Arm): Arm => ({ ...a, to: [a.to[0], a.to[1] / GROWN, a.to[2]] });
  return { ...p, left: down(p.left), right: down(p.right) };
}

export function furnish(plan: TavernPlan, candles: Candles, season: Season): Hall {
  const vents: Hall["vents"] = [];
  const watchers = area();
  for (const { dx, turned: t, ...p } of WATCHERS)
    watchers.folk.add({
      ...atTable(p),
      x: (plan.rim.x0 + plan.rim.x1) / 2 + dx,
      z: plan.table.z0 - 0.24,
      turn: t ?? 0,
      y: FLOOR,
    });
  // (The table's own margins first: their lamps matter most, should there be too many.)
  const rest = [fireside(plan, candles, vents, season), barroom(plan, candles, season)];
  const company = party(plan, candles);
  const tables = beyond(plan, candles);
  const areas = [margins(plan, candles, season), watchers, ...rest, company, ...tables];
  dressFor(season, plan, { far: (tables[1] as Area).works, near: company.works }, candles);
  return { areas, vents, trick: new Vector3(plan.round.x + 0.42, FLOOR + 1.42, plan.round.z - 0.5) };
}
