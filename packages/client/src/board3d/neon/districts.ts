/**
 * What stands on the city and hangs from it (PLAN-AA): the clutter of the roofs below ours, the balconies, the great
 * towers' fins, the expressway and the maglev's rail. Placed from the plan alone, the same at every game.
 */
import { BoxGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, SphereGeometry, Vector3 } from "three";
import type { Joinery } from "../common/kit";
import { hash } from "../common/noise";
import { type Air, NEON } from "./air";
import type { Faces } from "./facades";
import type { Building, NeonPlan } from "./plan";
import type { Tubes } from "./tubes";
import { lit, PAINTS } from "./works";

/** Where steam rises: a place and how strong. */
export type Vent = [x: number, y: number, z: number, strength: number];

/** What stands on a roof: a parapet around it, machines, ducts, tanks, a hut with a light on, masts. */
function clutter(b: Building, works: Joinery, air: Air, tubes: Tubes, vents: Vent[]): void {
  const { x0, x1, z0, z1, top: y, seed } = b;
  const [w, d] = [x1 - x0, z1 - z0];
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  for (const [bw, bd, x, z] of [
    [w, 0.14, cx, z1 - 0.07],
    [w, 0.14, cx, z0 + 0.07],
    [0.14, d, x0 + 0.07, cz],
    [0.14, d, x1 - 0.07, cz],
  ] as const)
    works.box(PAINTS.concrete, [bw, 0.22, bd], [x, y + 0.11, z]);
  const nx = Math.max(1, Math.floor((w - 0.8) / 1.45));
  const nz = Math.max(1, Math.floor((d - 0.8) / 1.45));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const r = (k: number) => hash(i, j, seed, k);
      const x = x0 + 0.8 + ((w - 1.6) * (i + 0.5)) / nx + (r(1) - 0.5) * 0.5;
      const z = z0 + 0.8 + ((d - 1.6) * (j + 0.5)) / nz + (r(2) - 0.5) * 0.5;
      const kind = r(3);
      if (kind < 0.34) {
        // Air conditioners, in rows.
        const n = 1 + Math.floor(r(4) * 3);
        for (let k = 0; k < n; k++) {
          const ax = x + (k - (n - 1) / 2) * 0.52;
          works.box(PAINTS.grey, [0.44, 0.34, 0.4], [ax, y + 0.21, z]);
          works.add(PAINTS.black, new CylinderGeometry(0.15, 0.15, 0.03, 10), [ax, y + 0.39, z]);
          works.box(PAINTS.steel, [0.32, 0.02, 0.03], [ax, y + 0.41, z], [0, r(5) * 3, 0]);
        }
      } else if (kind < 0.5) {
        // A duct with its elbow.
        const l = 0.9 + 0.8 * r(4);
        const along = r(5) < 0.5;
        works.box(PAINTS.steel, along ? [l, 0.2, 0.2] : [0.2, 0.2, l], [x, y + 0.26, z]);
        works.box(PAINTS.steel, [0.24, 0.42, 0.24], [x + (along ? l / 2 : 0), y + 0.21, z + (along ? 0 : l / 2)]);
        if (r(6) < 0.35) vents.push([x + (along ? l / 2 : 0), y + 0.5, z + (along ? 0 : l / 2), 0.8]);
      } else if (kind < 0.6) {
        // A tank on its legs.
        const rad = 0.3 + 0.16 * r(4);
        for (const [a, c] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ] as const)
          works.box(PAINTS.rust, [0.05, 0.4, 0.05], [x + a * rad * 0.65, y + 0.2, z + c * rad * 0.65]);
        works.add(r(5) < 0.5 ? PAINTS.rust : PAINTS.grey, new CylinderGeometry(rad, rad, 0.6, 12), [x, y + 0.68, z]);
        works.add(PAINTS.dark, new ConeGeometry(rad * 1.08, 0.2, 12), [x, y + 1.08, z]);
      } else if (kind < 0.7) {
        // The stairs' hut, its door open on a light.
        works.box(PAINTS.concrete, [0.9, 0.75, 0.8], [x, y + 0.375, z]);
        works.box(PAINTS.dark, [1, 0.07, 0.9], [x, y + 0.78, z]);
        const warm = r(4) < 0.6 ? "#ffb45a" : "#7fe6ff";
        works.box(lit(warm, 1.7), [0.3, 0.5, 0.02], [x + 0.12, y + 0.27, z + 0.405]);
        air.glow.add(x + 0.12, y + 0.4, z + 0.9, warm, 2.4, 3.2);
      } else if (kind < 0.82) {
        // A mast, its red light.
        const h = 1 + 1.1 * r(4);
        works.box(PAINTS.steel, [0.045, h, 0.045], [x, y + h / 2, z]);
        for (let k = 0; k < 3; k++)
          works.box(PAINTS.steel, [0.5 - k * 0.12, 0.025, 0.025], [x, y + h * (0.62 + k * 0.13), z], [0, 0.4, 0]);
        tubes.add(new SphereGeometry(0.045, 6, 5).translate(x, y + h + 0.03, z), "#ff2020", r(5), 3);
      } else if (kind < 0.9) {
        // A dish.
        works.box(PAINTS.steel, [0.06, 0.34, 0.06], [x, y + 0.17, z]);
        works.add(
          PAINTS.white,
          new SphereGeometry(0.3, 12, 5, 0, Math.PI * 2, 0, 1.05),
          [x, y + 0.36, z],
          [Math.PI - 0.9, r(5) * 3, 0],
          [1, 0.6, 1],
        );
      }
    }
  // A line of light under the parapet of some.
  if (seed % 2 === 0) {
    const c = NEON[seed % NEON.length] as string;
    const e = 0.03;
    const p = (x: number, z: number) => new Vector3(x, y + 0.02, z);
    if (x1 < 0) tubes.line([p(x0, z1 + e), p(x1 + e, z1 + e), p(x1 + e, z0)], 0.02, c);
    else tubes.line([p(x1, z1 + e), p(x0 - e, z1 + e), p(x0 - e, z0)], 0.02, c);
  }
}

/** Balconies on a block of flats, floor by floor, down to where the smog hides them; what people keep there. */
function balconies(b: Building, works: Joinery, floor: number): void {
  const cells = (span: number) => Math.max(1, Math.floor(span / 0.98 + 0.3));
  const faces: { n: number; cell: number; at(i: number): [number, number]; turn: number; out: [number, number] }[] = [];
  const front = cells(b.x1 - b.x0);
  faces.push({
    n: front,
    cell: (b.x1 - b.x0) / front,
    at: (i) => [b.x0 + ((i + 0.5) * (b.x1 - b.x0)) / front, b.z1],
    turn: 0,
    out: [0, 1],
  });
  const side = cells(b.z1 - b.z0);
  const right = b.x1 < 0;
  faces.push({
    n: side,
    cell: (b.z1 - b.z0) / side,
    at: (i) => [right ? b.x1 : b.x0, b.z1 - ((i + 0.5) * (b.z1 - b.z0)) / side],
    turn: Math.PI / 2,
    out: [right ? 1 : -1, 0],
  });
  faces.forEach((f, k) => {
    for (let j = 0; b.top - 0.32 - (j + 1) * 0.68 > floor; j++)
      for (let i = 0; i < f.n; i++) {
        const r = (n: number) => hash(i, j, b.seed + k, n);
        if (r(20) > 0.62) continue;
        const [x, z] = f.at(i);
        const y = b.top - 0.32 - (j + 1) * 0.68 + 0.1;
        const at = (d: number, up: number, along = 0): [number, number, number] => [
          x + f.out[0] * d + (f.out[1] ? along : 0),
          y + up,
          z + f.out[1] * d + (f.out[0] ? along : 0),
        ];
        const w = f.cell * 0.84;
        works.box(PAINTS.concrete, [w, 0.05, 0.3], at(0.15, 0), [0, f.turn, 0]);
        const front_ = r(21) < 0.5 ? PAINTS.dark : PAINTS.grey;
        works.box(front_, [w, 0.2, 0.025], at(0.29, 0.12), [0, f.turn, 0]);
        const what = r(22);
        if (what < 0.28) works.box(PAINTS.white, [0.24, 0.17, 0.12], at(0.18, 0.11, (r(23) - 0.5) * 0.4), [0, f.turn, 0]);
        else if (what < 0.46) works.box(PAINTS.green, [0.3, 0.13, 0.1], at(0.24, 0.24, (r(23) - 0.5) * 0.3), [0, f.turn, 0]);
        else if (what < 0.66)
          // Washing on the line.
          for (let q = -1; q < 2; q++)
            works.box(
              [PAINTS.white, PAINTS.red, PAINTS.yellow][Math.floor(r(24 + q) * 3)] as typeof PAINTS.white,
              [0.13, 0.17, 0.012],
              at(0.2, 0.33, q * 0.17),
              [0, f.turn, 0],
            );
      }
  });
}

/** The great tower's bones: fins from the streets up, a belt every few floors. */
function fins(b: Building, works: Joinery, street: number): void {
  const cols = Math.max(1, Math.floor((b.x1 - b.x0) / 1.24 + 0.3));
  const cell = (b.x1 - b.x0) / cols;
  const h = 2 - street;
  for (let i = 0; i <= cols; i++) {
    if (i > 0 && i < cols && (i + b.seed) % 2 === 0) continue;
    works.box(PAINTS.dark, [0.13, h, 0.22], [b.x0 + i * cell, street + h / 2, b.z1 + 0.09]);
  }
  for (let y = -3.4; y > -16; y -= 4.44)
    works.box(PAINTS.steel, [b.x1 - b.x0 + 0.1, 0.12, 0.3], [(b.x0 + b.x1) / 2, y, b.z1 + 0.1]);
}

/** The expressway: its road (`facades.ts` draws the traffic on it), its walls, its lines of light, its pillars. */
function expressway(plan: NeonPlan, works: Joinery, tubes: Tubes, faces: (add: (f: Faces) => void) => void): void {
  const curve = new CatmullRomCurve3(plan.expressway.map((p) => new Vector3(...p)));
  const points = curve.getSpacedPoints(64);
  const WIDE = 1.5;
  faces((f) => f.ribbon(points, WIDE, 5));
  const sides = [-1, 1].map((s) =>
    points.map((p, i) => {
      const t = curve.getTangentAt(i / 64);
      const l = Math.hypot(t.x, t.z);
      return new Vector3(p.x + (-t.z / l) * s * (WIDE / 2 + 0.05), p.y, p.z + (t.x / l) * s * (WIDE / 2 + 0.05));
    }),
  );
  sides.forEach((line, k) => {
    tubes.line(
      line.map((p) => p.clone().setY(p.y + 0.17)),
      0.022,
      k ? "#ffa420" : "#22e4ff",
    );
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i] as Vector3;
      const b = line[i + 1] as Vector3;
      if (Math.abs((a.x + b.x) / 2) > (plan.roof.x1 - plan.roof.x0) / 2 + 13) continue;
      const l = a.distanceTo(b);
      works.box(
        PAINTS.concrete,
        [l + 0.02, 0.36, 0.07],
        [(a.x + b.x) / 2, (a.y + b.y) / 2 - 0.04, (a.z + b.z) / 2],
        [0, -Math.atan2(b.z - a.z, b.x - a.x), Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z))],
      );
    }
  });
  for (let i = 4; i < 64; i += 5) {
    const p = points[i] as Vector3;
    // (None in the canyon: cars fly there.)
    if (p.x > plan.roof.x0 - 7.4 && p.x < plan.roof.x0 - 4.2) continue;
    works.box(PAINTS.concrete, [0.4, p.y - plan.street - 0.1, 0.4], [p.x, (p.y + plan.street) / 2 - 0.1, p.z]);
    works.box(PAINTS.concrete, [0.6, 0.2, WIDE], [p.x, p.y - 0.18, p.z]);
  }
}

/** The maglev's rail, along our roof's left side and off between the towers. */
function rail(plan: NeonPlan, works: Joinery, tubes: Tubes): void {
  const { x, y, from, to } = plan.rail;
  const mid = (from + to) / 2;
  for (const s of [-1, 1]) {
    works.box(PAINTS.grey, [0.085, 0.13, from - to], [x + s * 0.19, y - 0.07, mid]);
    works.box(PAINTS.steel, [0.05, 0.07, from - to], [x + s * 0.12, y - 0.4, mid]);
    tubes.line(
      [new Vector3(x + s * 0.242, y - 0.06, from), new Vector3(x + s * 0.242, y - 0.06, to)],
      0.013,
      s > 0 ? "#22e4ff" : "#8b5cff",
    );
  }
  works.box(PAINTS.dark, [0.09, 0.05, from - to], [x, y - 0.07, mid]);
  // Its ties, and the coils between them, lit one after the other as if a train drew near.
  const last = plan.roof.z0 - 16;
  for (let z = from, i = 0; z > last; z -= 0.52, i++) {
    works.box(PAINTS.steel, [0.36, 0.05, 0.09], [x, y - 0.11, z]);
    works.box(PAINTS.steel, [0.03, 0.4, 0.03], [x + (i % 2 ? 0.15 : -0.15), y - 0.25, z], [i % 2 ? 0.9 : -0.9, 0, 0]);
    if (i % 2) tubes.add(new BoxGeometry(0.05, 0.012, 0.2).translate(x, y - 0.035, z - 0.26), "#ff2bd6", 1 - (i % 16) / 16, 3);
  }
  // Its pillars: laid from our roof's far edge, clear of the ways that cross under it (`traffic.ts`, `holograms.ts`).
  const PITCH = 6.4;
  const first = plan.roof.z0 - 3.8;
  for (let z = first + PITCH * Math.floor((from - 3 - first) / PITCH); z > to; z -= PITCH) {
    works.box(PAINTS.concrete, [0.36, y - plan.street, 0.5], [x, (y + plan.street) / 2 - 0.2, z]);
    works.box(PAINTS.concrete, [0.8, 0.18, 0.5], [x, y - 0.4, z]);
  }
}

export function furnish(o: {
  plan: NeonPlan;
  works: Joinery;
  air: Air;
  tubes: Tubes;
  vents: Vent[];
  faces: (add: (f: Faces) => void) => void;
}): void {
  const { plan, works, air, tubes, vents } = o;
  const near = plan.buildings.slice(2, 10);
  for (const b of near) {
    if (b !== plan.bar && b.top < 0) clutter(b, works, air, tubes, vents);
    if (b.style === "flats") balconies(b, works, -15);
  }
  fins(plan.dragon, works, plan.street);
  expressway(plan, works, tubes, o.faces);
  rail(plan, works, tubes);
}
