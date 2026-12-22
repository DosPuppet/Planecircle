/**
 * The bar (PLAN-AB), across the hall's far right corner: a counter of panelled oak, its brass rail, taps; behind it the
 * great dresser, casks on the left, bottles on lit shelves, each a glass of its own color; lanterns on a beam above.
 */
import { BoxGeometry, Vector3 } from "three";
import { Joinery, type Paint, tube } from "../common/kit";
import { hash } from "../common/noise";
import type { Season } from "../diorama";
import { type Candles, wax } from "./candles";
import { footing, lantern, plate, stool } from "./furniture";
import { ball, block, cask, lit, PAINTS, paint, post, tankard, turned } from "./kit";
import type { TavernPlan } from "./plan";
import { garland } from "./seasons";

/** The counter: its length, its depth, its height. */
const COUNTER = { long: 3.5, deep: 0.46, tall: 0.68 } as const;
const BACK = -1.32;
const GLASS = ["#1f7a3c", "#b8641a", "#a01820", "#1c4fb0", "#6a2a9c", "#c9a13a", "#1a8a8a", "#d8d2b0"] as const;

/** A bottle's outline, by its kind (radius, height). */
const BOTTLES: [number, number][][] = [
  [
    [0, 0],
    [0.042, 0],
    [0.044, 0.15],
    [0.018, 0.2],
    [0.015, 0.27],
    [0.02, 0.28],
    [0, 0.28],
  ],
  [
    [0, 0],
    [0.06, 0],
    [0.064, 0.09],
    [0.03, 0.16],
    [0.016, 0.19],
    [0.016, 0.24],
    [0.022, 0.25],
    [0, 0.25],
  ],
  [
    [0, 0],
    [0.036, 0],
    [0.038, 0.2],
    [0.016, 0.24],
    [0.014, 0.31],
    [0, 0.32],
  ],
  [
    [0, 0],
    [0.03, 0.005],
    [0.066, 0.05],
    [0.066, 0.08],
    [0.024, 0.14],
    [0.014, 0.17],
    [0.014, 0.22],
    [0.02, 0.23],
    [0, 0.23],
  ],
  [
    [0, 0],
    [0.05, 0],
    [0.05, 0.12],
    [0.044, 0.135],
    [0.02, 0.14],
    [0.02, 0.17],
    [0, 0.175],
  ],
];

export function openBar(o: { plan: TavernPlan; works: Joinery; candles: Candles; season: Season }): void {
  const { plan, candles } = o;
  const to = footing(plan.bar);
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(to);
  const w = new Joinery();
  const { long, deep, tall } = COUNTER;

  // The counter: its top, its panels between pilasters, a plinth; the rail for the feet.
  block(w, PAINTS.oak, [long + 0.16, 0.065, deep + 0.16], [0, tall, 0]);
  block(w, paint("#8a5630", 0.38, 0, 0, 1), [long + 0.1, 0.012, deep + 0.1], [0, tall + 0.036, 0]);
  block(w, PAINTS.darkOak, [long, tall - 0.04, deep - 0.06], [0, (tall - 0.04) / 2, 0]);
  block(w, PAINTS.oak, [long + 0.06, 0.1, deep + 0.02], [0, 0.05, 0]);
  const panels = 6;
  for (let i = 0; i <= panels; i++) {
    const x = -long / 2 + (i / panels) * long;
    block(w, PAINTS.oak, [0.1, tall - 0.12, 0.05], [x, tall / 2, deep / 2 - 0.015]);
    if (i === panels) break;
    const mid = x + long / panels / 2;
    const wide = long / panels - 0.2;
    block(w, PAINTS.oak, [wide, 0.34, 0.03], [mid, 0.36, deep / 2 - 0.02]);
    block(w, PAINTS.darkOak, [wide - 0.09, 0.25, 0.02], [mid, 0.36, deep / 2]);
    ball(w, PAINTS.brass, 0.03, [mid, 0.36, deep / 2 + 0.012], [1, 1, 0.6], undefined, 7);
  }
  post(w, PAINTS.brass, 0.019, 0.019, long, [0, 0.17, deep / 2 + 0.15], [0, 0, Math.PI / 2], 8);
  for (let i = 0; i <= 4; i++)
    w.box(PAINTS.brass, [0.03, 0.03, 0.16], [-long / 2 + 0.1 + (i / 4) * (long - 0.2), 0.17, deep / 2 + 0.07]);

  // On it: taps, tankards waiting, supper, candles.
  const top = tall + 0.043;
  for (const x of [-0.62, -0.42, -0.22]) {
    turned(
      w,
      PAINTS.brass,
      [
        [0.045, 0],
        [0.028, 0.03],
        [0.022, 0.2],
        [0.034, 0.24],
        [0, 0.26],
      ],
      [x, top, -0.08],
      9,
    );
    w.box(PAINTS.brass, [0.018, 0.018, 0.13], [x, top + 0.18, -0.01]);
    post(w, PAINTS.darkOak, 0.02, 0.012, 0.13, [x, top + 0.31, -0.08], undefined, 7);
  }
  for (const [x, z, k] of [
    [-1.42, 0.02, 0],
    [-1.24, 0.1, 1],
    [-1.3, -0.1, 0],
    [0.42, 0.06, 1],
    [1.1, 0.1, 0],
    [1.5, -0.02, 0],
  ] as const)
    tankard(w, [x, top, z], 0.165, x * 7, k === 1);
  plate(w, [0.86, top, 0.05], 11);
  plate(w, [-1.0, top, 0.08], 4);
  const flames: Vector3[] = [];
  for (const [x, z, h] of [
    [0.12, -0.12, 0.2],
    [1.34, -0.12, 0.26],
    [-1.6, -0.08, 0.22],
  ] as const) {
    turned(
      w,
      PAINTS.brass,
      [
        [0, 0],
        [0.06, 0.003],
        [0.066, 0.014],
        [0, 0.014],
      ],
      [x, top, z],
      9,
    );
    flames.push(wax(w, [x, top + 0.012, z], h, 0.034, Math.round(x * 10) + 60));
  }

  // The dresser: cupboards, uprights, shelves lit from behind.
  const wide = long + 0.3;
  const bays = [-wide / 2, -wide / 2 + 1.42, 0.7, wide / 2];
  block(w, PAINTS.darkOak, [wide, 0.72, 0.4], [0, 0.36, BACK - 0.05]);
  block(w, PAINTS.oak, [wide + 0.1, 0.05, 0.5], [0, 0.74, BACK - 0.03]);
  block(w, PAINTS.darkOak, [wide, 1.9, 0.05], [0, 1.65, BACK - 0.24]);
  for (const x of bays) block(w, PAINTS.oak, [0.09, 1.85, 0.34], [x, 1.65, BACK - 0.06]);
  block(w, PAINTS.oak, [wide + 0.26, 0.09, 0.46], [0, 2.58, BACK - 0.03]);
  block(w, PAINTS.darkOak, [wide + 0.16, 0.1, 0.4], [0, 2.49, BACK - 0.03]);
  const shelves = [0.765, 1.3, 1.79];
  bays.slice(0, -1).forEach((x0, b) => {
    const x1 = bays[b + 1] as number;
    const mid = (x0 + x1) / 2;
    const room = x1 - x0 - 0.1;
    if (b === 0) {
      // The casks, three and two, their taps.
      for (const [i, j] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        const x = mid + (i - 0.5) * 0.64;
        const y = 1.07 + j * 0.62;
        cask(w, 0.29, 0.5, [x, y, BACK], [Math.PI / 2, 0, 0]);
        w.box(PAINTS.brass, [0.03, 0.03, 0.1], [x, y - 0.14, BACK + 0.28]);
        w.box(PAINTS.brass, [0.025, 0.09, 0.025], [x, y - 0.12, BACK + 0.3]);
      }
      block(w, PAINTS.oak, [room, 0.045, 0.32], [mid, 1.4, BACK - 0.05]);
      block(w, PAINTS.oak, [room, 0.045, 0.32], [mid, 2.02, BACK - 0.05]);
      for (let i = 0; i < 5; i++) tankard(w, [mid - 0.5 + i * 0.25, 2.045, BACK + 0.02], 0.2, i, i % 2 === 0);
      return;
    }
    // What lights the bottles from behind.
    w.add(lit("#ff9a3c", 0.55), new BoxGeometry(room, 1.62, 0.01), [mid, 1.6, BACK - 0.2]);
    shelves.forEach((y, n) => {
      if (n) block(w, PAINTS.oak, [room, 0.04, 0.3], [mid, y - 0.02, BACK - 0.05]);
      const count = Math.floor(room / 0.135);
      for (let i = 0; i < count; i++) {
        const k = hash(i, n, b, 31);
        if (k > 0.94) continue;
        const color = GLASS[Math.floor(hash(i, n, b, 32) * GLASS.length)] as string;
        const glass: Paint = paint(color, 0.12, 0, 1.15);
        const s = 1.05 + 0.35 * hash(i, n, b, 33);
        turned(
          w,
          glass,
          (BOTTLES[Math.floor(hash(i, n, b, 34) * BOTTLES.length)] as [number, number][]).map(([r, h]) => [r * s, h * s]),
          [x0 + 0.12 + ((i + 0.5) / count) * room, y, BACK - 0.02 + 0.05 * (hash(i, n, b, 35) - 0.5)],
          8,
        );
        if (k < 0.5)
          ball(
            w,
            PAINTS.darkOak,
            0.016,
            [x0 + 0.12 + ((i + 0.5) / count) * room, y + 0.29 * s, BACK - 0.02],
            undefined,
            undefined,
            5,
          );
      }
    });
  });

  // Its lanterns, on brackets of wrought iron from the dresser's uprights.
  for (const x of [bays[0] as number, bays[2] as number, bays[3] as number]) {
    const out = BACK + 0.78;
    w.add(
      PAINTS.iron,
      tube(
        [
          new Vector3(x, 2.2, BACK + 0.1),
          new Vector3(x, 2.42, BACK + 0.34),
          new Vector3(x, 2.46, BACK + 0.6),
          new Vector3(x, 2.38, out),
        ],
        0.016,
        6,
      ),
    );
    w.box(PAINTS.iron, [0.016, 0.016, 0.56], [x, 2.2, BACK + 0.38], [-0.3, 0, 0]);
    lantern(w, candles, new Vector3(x, 2.36, out), 1.05, (v) => v.applyMatrix4(to), { power: 2.3, reach: 4.4, glow: 0.7 });
  }
  for (const x of [-1.2, -0.45, 1.3]) stool(w, x, deep / 2 + 0.42, 0, 0.42);
  // The season's garland along its cornice.
  const edge = Array.from({ length: 21 }, (_, i) => {
    const u = i / 20;
    return new Vector3((u - 0.5) * (wide + 0.2), 2.6 - 0.13 * Math.abs(Math.sin(u * 3 * Math.PI)), BACK + 0.24);
  });
  garland(w, edge, o.season, 0.12, 5);
  o.works.take(w, to);
  for (const f of flames) candles.light(f.applyMatrix4(to), 0.12);
  candles.lamp(at(0.12, top + 0.34, -0.05), { power: 0.7, reach: 2.2, glow: 0.4 });
  // The shelves' own light, on the innkeeper's back and the counter.
  candles.lamp(at(1.1, 1.5, BACK + 0.45), { color: "#ffa24a", power: 1, reach: 2.4, glow: 0 });
}
