/** The tavern's furniture (PLAN-AB): tables, stools, benches, the armchair, lanterns, casks and crates, and what lies on them. */
import { BoxGeometry, ConeGeometry, Matrix4, TorusGeometry, Vector3 } from "three";
import { Joinery, type Paint, type Triple, tube } from "../common/kit";
import { hash } from "../common/noise";
import { type Candles, wax } from "./candles";
import { ball, block, cask, cloth, disc, lit, PAINTS, paint, post, tankard, tinted, turned } from "./kit";
import { FLOOR, from, GROWN, type Spot } from "./plan";

/** A piece of furniture's place in the hall: on the floor, grown to its folk's size. */
export function footing(s: Spot, y = FLOOR): Matrix4 {
  return new Matrix4()
    .makeRotationY(s.turn)
    .scale(new Vector3(GROWN, GROWN, GROWN))
    .setPosition(s.x, y, s.z);
}

/** Places a piece built around its own middle; it gives the way to place what goes with it. */
export function stand(works: Joinery, piece: Joinery, s: Spot): (x: number, y: number, z: number) => Vector3 {
  const to = footing(s);
  works.take(piece, to);
  return (px, py, pz) => new Vector3(px, py, pz).applyMatrix4(to);
}

export function stool(w: Joinery, x: number, z: number, y = FLOOR, tall = 0.38): void {
  turned(
    w,
    PAINTS.oak,
    [
      [0, tall - 0.045],
      [0.15, tall - 0.045],
      [0.165, tall - 0.02],
      [0.155, tall],
      [0, tall],
    ],
    [x, y, z],
    12,
  );
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + hash(Math.round(x * 9), Math.round(z * 9)) * 2;
    post(
      w,
      PAINTS.darkOak,
      0.02,
      0.026,
      tall,
      [x + Math.cos(a) * 0.11, y + tall / 2 - 0.02, z + Math.sin(a) * 0.11],
      [Math.sin(a) * 0.16, 0, -Math.cos(a) * 0.16],
      6,
    );
  }
}

export function bench(w: Joinery, long: number, at: Triple, turn = 0): void {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  block(w, PAINTS.oak, [long, 0.055, 0.26], [at[0], at[1] + 0.36, at[2]], [0, turn, 0]);
  for (const k of [-1, 1]) {
    const d = k * (long / 2 - 0.25);
    block(w, PAINTS.darkOak, [0.06, 0.34, 0.22], [at[0] + c * d, at[1] + 0.17, at[2] - s * d], [0, turn, 0]);
  }
}

/** A trestle table; its top is at 0.62. */
export function longTable(w: Joinery, long: number, deep: number, at: Triple): void {
  const boards = 3;
  for (let i = 0; i < boards; i++)
    block(
      w,
      i % 2 ? PAINTS.oak : tinted(PAINTS.oak, "#74492a"),
      [long, 0.06, deep / boards - 0.012],
      [at[0], at[1] + 0.59, at[2] + (i - (boards - 1) / 2) * (deep / boards)],
    );
  for (const k of [-1, 1]) {
    const x = at[0] + k * (long / 2 - 0.4);
    block(w, PAINTS.darkOak, [0.09, 0.56, 0.14], [x, at[1] + 0.28, at[2]]);
    block(w, PAINTS.darkOak, [0.1, 0.07, deep * 0.86], [x, at[1] + 0.035, at[2]]);
    block(w, PAINTS.darkOak, [0.1, 0.07, deep * 0.8], [x, at[1] + 0.52, at[2]]);
  }
  block(w, PAINTS.darkOak, [long - 0.8, 0.06, 0.05], [at[0], at[1] + 0.24, at[2]]);
}

/** Supper: a trencher with something on it. */
export function plate(w: Joinery, at: Triple, seed: number): void {
  turned(
    w,
    hash(seed, 1) > 0.4 ? PAINTS.pewter : PAINTS.oak,
    [
      [0, 0.006],
      [0.075, 0.006],
      [0.105, 0.02],
      [0.11, 0.024],
      [0.08, 0.014],
      [0, 0.014],
    ],
    at,
    12,
  );
  const k = hash(seed, 2);
  const [x, y, z] = at;
  if (k < 0.35) {
    // A roast fowl, its two legs in the air.
    ball(w, paint("#8a4c1c", 0.35), 0.055, [x, y + 0.045, z], [1.15, 0.8, 0.95], undefined, 9);
    for (const s of [-1, 1])
      w.add(paint("#7a3f16", 0.35), new ConeGeometry(0.018, 0.075, 6), [x + 0.045, y + 0.075, z + s * 0.03], [s * 0.5, 0, -0.7]);
  } else if (k < 0.7) {
    // Bread and cheese.
    ball(w, paint("#a8713a", 0.8), 0.05, [x - 0.02, y + 0.035, z], [1.4, 0.75, 0.85], undefined, 8);
    w.box(paint("#d9a533", 0.6), [0.05, 0.035, 0.06], [x + 0.055, y + 0.032, z + 0.025], [0, 0.6, 0]);
  } else {
    turned(
      w,
      paint("#5d3a1e", 0.5),
      [
        [0, 0.01],
        [0.05, 0.015],
        [0.068, 0.055],
        [0.06, 0.055],
        [0.05, 0.045],
        [0, 0.045],
      ],
      at,
      10,
    );
    ball(w, paint("#8f4a1f", 0.4), 0.05, [x, y + 0.045, z], [1, 0.15, 1], undefined, 8);
  }
}

/** The adventurers' table, round, with its lantern candles, their cards, their gold; its top is at 0.62. */
export function roundTable(works: Joinery, s: Spot, candles: Candles): void {
  const w = new Joinery();
  const r = 0.74;
  turned(
    w,
    PAINTS.oak,
    [
      [0, 0.56],
      [r - 0.05, 0.56],
      [r, 0.58],
      [r, 0.61],
      [r - 0.02, 0.619],
    ],
    [0, 0, 0],
    26,
  );
  disc(w, PAINTS.oak, r - 0.02, [0, 0.619, 0], 26);
  turned(
    w,
    PAINTS.iron,
    [
      [r + 0.002, 0.578],
      [r + 0.01, 0.58],
      [r + 0.01, 0.606],
      [r + 0.002, 0.608],
    ],
    [0, 0, 0],
    26,
  );
  turned(
    w,
    PAINTS.darkOak,
    [
      [0.32, 0],
      [0.3, 0.05],
      [0.12, 0.1],
      [0.09, 0.24],
      [0.14, 0.34],
      [0.09, 0.46],
      [0.26, 0.56],
    ],
    [0, 0, 0],
    12,
  );
  const top = 0.622;
  // A map unrolled, its corner held by a dagger; gold; the hands played.
  w.box(PAINTS.parchment, [0.46, 0.006, 0.34], [0.12, top + 0.004, 0.16], [0, 0.35, 0]);
  w.box(paint("#7a4a22", 0.9), [0.36, 0.002, 0.012], [0.11, top + 0.0085, 0.14], [0, 0.6, 0]);
  w.box(paint("#7a1c14", 0.9), [0.1, 0.002, 0.016], [0.2, top + 0.0085, 0.2], [0, 1.2, 0]);
  w.box(paint("#7a1c14", 0.9), [0.1, 0.002, 0.016], [0.2, top + 0.0088, 0.2], [0, -0.4, 0]);
  w.box(PAINTS.pewter, [0.028, 0.16, 0.006], [0.3, top + 0.08, 0.05], [0.2, 0.4, 0.12]);
  w.box(PAINTS.brass, [0.085, 0.014, 0.014], [0.29, top + 0.165, 0.065], [0.2, 0.4, 0.12]);
  w.box(PAINTS.darkOak, [0.02, 0.075, 0.018], [0.285, top + 0.205, 0.075], [0.2, 0.4, 0.12]);
  for (let i = 0; i < 26; i++) {
    const a = hash(i, 41) * 6.28;
    const d = 0.13 * Math.sqrt(hash(i, 42));
    turned(
      w,
      PAINTS.gold,
      [
        [0, 0],
        [0.021, 0],
        [0.021, 0.006],
        [0, 0.006],
      ],
      [-0.2 + Math.cos(a) * d, top + 0.012 * Math.max(0, Math.floor((0.13 - d) * 24)) + 0.003 * (i % 3), -0.14 + Math.sin(a) * d],
      7,
    );
  }
  for (let i = 0; i < 7; i++)
    w.box(
      paint(i % 3 ? "#e2d4ae" : "#93231c", 0.7),
      [0.064, 0.003, 0.092],
      [-0.02 + 0.05 * (i % 4) - 0.12, top + 0.004 + i * 0.0012, 0.3 - 0.05 * Math.floor(i / 4) - 0.02 * i],
      [0, hash(i, 43) * 2.4, 0],
    );
  tankard(w, [0.45, top, -0.18], 0.16, 1);
  tankard(w, [-0.46, top, 0.24], 0.16, 3.4, true);
  tankard(w, [-0.42, top, -0.36], 0.16, 4.4);
  plate(w, [0.12, top, -0.44], 3);
  const lit: Vector3[] = [];
  for (const [x, z, h, k] of [
    [0.06, -0.12, 0.24, 1],
    [0.15, -0.06, 0.14, 2],
    [0.02, -0.02, 0.18, 3],
  ] as const) {
    turned(
      w,
      PAINTS.brass,
      [
        [0, 0],
        [0.065, 0.004],
        [0.07, 0.014],
        [0, 0.014],
      ],
      [x, top, z],
      9,
    );
    lit.push(wax(w, [x, top + 0.012, z], h, 0.034, k + 20));
  }
  const at = stand(works, w, s);
  for (const f of lit) candles.light(at(f.x, f.y, f.z), 0.13);
  candles.lamp(at(0.07, top + 0.36, -0.07), { power: 1.15, reach: 3.1, glow: 0.7 });
}

/** A wing chair of buttoned leather, facing its own front. */
export function armchair(works: Joinery, s: Spot): void {
  const w = new Joinery();
  const hide = paint("#4c2413", 0.5, 0, 0, 3);
  w.box(hide, [0.62, 0.2, 0.56], [0, 0.3, 0.02]);
  w.box(hide, [0.62, 0.78, 0.15], [0, 0.72, -0.26], [-0.12, 0, 0]);
  for (const k of [-1, 1]) {
    w.box(hide, [0.12, 0.34, 0.58], [k * 0.35, 0.42, 0.02]);
    post(w, hide, 0.078, 0.078, 0.6, [k * 0.35, 0.6, 0.02], [Math.PI / 2, 0, 0], 9);
    w.box(hide, [0.075, 0.44, 0.24], [k * 0.33, 0.88, -0.17], [-0.12, k * 0.12, 0]);
    for (const f of [-1, 1])
      turned(
        w,
        PAINTS.darkOak,
        [
          [0.02, 0],
          [0.036, 0.06],
          [0.028, 0.14],
          [0.04, 0.21],
        ],
        [k * 0.3, 0, f * 0.24],
        8,
      );
  }
  post(w, hide, 0.082, 0.082, 0.62, [0, 1.1, -0.3], [0, 0, Math.PI / 2], 9);
  for (let i = 0; i < 6; i++)
    ball(
      w,
      PAINTS.brass,
      0.014,
      [-0.2 + 0.2 * (i % 3), 0.62 + 0.2 * Math.floor(i / 3), -0.18 - 0.024 * Math.floor(i / 3)],
      undefined,
      undefined,
      5,
    );
  stand(works, w, s);
}

/** An iron lantern with panes of horn, hung by its ring (`at`: its ring); its lamp. */
export function lantern(w: Joinery, candles: Candles, at: Vector3, size = 1, to?: (v: Vector3) => Vector3, glow = {}): void {
  const s = size;
  const y = at.y - 0.46 * s;
  const p: Triple = [at.x, y, at.z];
  turned(
    w,
    PAINTS.iron,
    [
      [0, 0],
      [0.12 * s, 0],
      [0.13 * s, 0.03 * s],
      [0, 0.03 * s],
    ],
    p,
    6,
  );
  turned(
    w,
    lit("#ffb45a", 1.5),
    [
      [0.088 * s, 0.03 * s],
      [0.1 * s, 0.14 * s],
      [0.088 * s, 0.25 * s],
    ],
    p,
    6,
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    w.box(
      PAINTS.iron,
      [0.014 * s, 0.23 * s, 0.014 * s],
      [at.x + Math.sin(a) * 0.1 * s, y + 0.14 * s, at.z + Math.cos(a) * 0.1 * s],
      [0, a, 0],
    );
  }
  turned(
    w,
    PAINTS.iron,
    [
      [0.135 * s, 0.25 * s],
      [0.12 * s, 0.28 * s],
      [0.03 * s, 0.38 * s],
      [0.03 * s, 0.4 * s],
      [0, 0.4 * s],
    ],
    p,
    6,
  );
  w.add(PAINTS.iron, new TorusGeometry(0.035 * s, 0.008 * s, 5, 12), [at.x, y + 0.43 * s, at.z]);
  const lamp = new Vector3(at.x, y + 0.14 * s, at.z);
  candles.lamp(to ? to(lamp) : lamp, { color: "#ffa850", power: 1.5, reach: 3.6, glow: 0.8, ...glow });
}

/** A lantern on an iron post. */
export function lampPost(works: Joinery, candles: Candles, s: Spot, tall: number, glow = {}): void {
  const w = new Joinery();
  turned(
    w,
    PAINTS.iron,
    [
      [0.12, 0],
      [0.12, 0.03],
      [0.03, 0.08],
      [0.022, 0.12],
      [0.02, tall],
      [0.035, tall + 0.02],
      [0, tall + 0.06],
    ],
    [0, 0, 0],
    8,
  );
  const arm = [0, 0.35, 0.7, 1].map((u) => new Vector3(0, tall - 0.06 + 0.1 * Math.sin(u * 2.6), u * 0.24));
  w.add(PAINTS.iron, tube(arm, 0.012, 6));
  const to = footing(s);
  lantern(w, candles, new Vector3(0, tall - 0.02, 0.24), 0.85, (v) => v.applyMatrix4(to), glow);
  works.take(w, to);
}

/** Casks: one lying on its cradle, others standing about; sacks and a crate. */
export function stores(works: Joinery, s: Spot, kind: "casks" | "crates"): void {
  const w = new Joinery();
  if (kind === "casks") {
    cask(w, 0.3, 0.72, [0, 0.36, 0]);
    cask(w, 0.27, 0.64, [0.5, 0.32, -0.36]);
    cask(w, 0.24, 0.62, [-0.06, 0.24, 0.62], [0, 0.3, Math.PI / 2]);
    for (const k of [-0.24, 0.24])
      block(w, PAINTS.darkOak, [0.07, 0.08, 0.34], [-0.06 + k * 0.95, 0.04, 0.62 - k * 0.3], [0, 0.3, 0]);
    tankard(w, [0.06, 0.72, 0.05], 0.16, 1.2);
    tankard(w, [-0.12, 0.72, -0.06], 0.15, 3.1, true);
  } else {
    const crate = (x: number, y: number, z: number, a: number, t: number) => {
      const c = new Joinery();
      c.add(PAINTS.black, new BoxGeometry(a - 0.05, a - 0.05, a - 0.05));
      for (const f of [0, 1, 2, 3]) {
        const side = new Joinery();
        for (let i = 0; i < 3; i++) block(side, PAINTS.pine, [a, a / 3 - 0.018, 0.03], [0, (i - 1) * (a / 3), a / 2 - 0.015]);
        for (const k of [-1, 1]) block(side, PAINTS.oak, [0.06, a, 0.02], [k * (a / 2 - 0.04), 0, a / 2 + 0.008]);
        c.take(side, new Matrix4().makeRotationY((f * Math.PI) / 2));
      }
      for (let i = 0; i < 3; i++) block(c, PAINTS.pine, [a, 0.03, a / 3 - 0.018], [0, a / 2 - 0.012, (i - 1) * (a / 3)]);
      w.take(c, new Matrix4().makeRotationY(t).setPosition(x, y + a / 2, z));
    };
    crate(0, 0, 0, 0.56, 0.2);
    crate(0.04, 0.56, -0.02, 0.4, 0.7);
    for (const [x, z, k] of [
      [-0.5, 0.2, 0],
      [-0.36, 0.52, 1],
      [0.34, 0.48, 2],
    ] as const) {
      const sack: Paint = cloth(k % 2 ? "#8f7a52" : "#a08a60");
      ball(w, sack, 0.21, [x, 0.17, z], [1, 0.95, 0.9], [0, k, 0], 11);
      ball(w, sack, 0.08, [x + 0.01, 0.37, z], [1, 0.8, 1], undefined, 8);
      w.add(PAINTS.darkOak, new TorusGeometry(0.05, 0.014, 5, 10), [x + 0.01, 0.35, z], [Math.PI / 2, 0, 0]);
    }
  }
  stand(works, w, s);
}

/** Seats around a round table: where, which way they face. */
export function around(s: Spot, r: number, turns: number[]): Spot[] {
  return turns.map((a) => ({ ...from({ ...s, turn: a }, 0, r * GROWN), turn: a + Math.PI }));
}
