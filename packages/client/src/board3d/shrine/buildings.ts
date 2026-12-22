/**
 * The shrine's buildings (PLAN-X X2, rebuilt in PLAN-Z), each from its parts into one mesh for all (`kit.ts`): the
 * five-story pagoda, its windows lit; the great torii standing in the water, after Itsukushima's; the arched bridge
 * (taiko-bashi) from the stage to the pagoda's island. Their heights are for this camera: it looks down at them, so
 * the stories are tall and the eaves short enough for the lit windows to show under each roof.
 */
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, LatheGeometry, Matrix4, SphereGeometry, Vector2, Vector3 } from "three";
import { Joinery, type Triple, tube } from "../common/kit";
import { curvedBeam, PAINTS, snowRidge, swept, tiledRoof } from "./kit";

const TURNS = [0, 1, 2, 3].map((k) => (k * Math.PI) / 2);

/** Each story of the pagoda: half its walls' width, its walls' height. */
const STORIES: [number, number][] = [
  [0.47, 0.46],
  [0.42, 0.37],
  [0.375, 0.35],
  [0.33, 0.34],
  [0.285, 0.33],
];
const OVERHANG = 0.36;

export interface Pagoda {
  /** Its height, to the tip of the spire. */
  height: number;
  /** Before the lit windows of each story, over the front left corner (their light on the roof below). */
  lights: Triple[];
}

/** The pagoda from y = 0, facing +z. */
export function pagoda(j: Joinery, snow: number): Pagoda {
  const m = new Matrix4();
  const lights: Triple[] = [];
  // Two steps of stone, a stair before the door.
  j.box(PAINTS.stone, [1.62, 0.1, 1.62], [0, 0.05, 0]);
  j.box(PAINTS.stone, [1.36, 0.1, 1.36], [0, 0.14, 0]);
  for (let k = 0; k < 3; k++) j.box(PAINTS.stone, [0.42, 0.06, 0.1], [0, 0.03 + k * 0.055, 0.98 - k * 0.09]);
  let y = 0.19;
  STORIES.forEach(([b, h], i) => {
    const wall = new Joinery();
    // One face: its posts, its beams, three bays of lit paper behind a lattice (a door in the middle of the first).
    const bay = (2 * b) / 3;
    wall.box(PAINTS.plaster, [2 * b - 0.02, h, 0.02], [0, h / 2, b - 0.02]);
    for (const x of [-b, -b / 3, b / 3]) wall.box(PAINTS.red, [0.05, h, 0.05], [x, h / 2, b]);
    for (const [at, size] of [
      [0.03, 0.05],
      [h * 0.8, 0.04],
      [h - 0.02, 0.05],
    ] as const)
      wall.box(PAINTS.red, [2 * b + 0.04, size, 0.035], [0, at, b + 0.004]);
    for (const k of [-1, 0, 1]) {
      const x = k * bay;
      if (i === 0 && k === 0) {
        for (const s of [-1, 1]) {
          wall.box(PAINTS.redDark, [bay * 0.36, h * 0.7, 0.02], [x + s * bay * 0.19, h * 0.42, b]);
          for (let r = 0; r < 4; r++)
            wall.box(PAINTS.gold, [0.016, 0.016, 0.012], [x + s * bay * 0.19, h * (0.18 + r * 0.15), b + 0.014]);
        }
        continue;
      }
      wall.box(PAINTS.window, [bay * 0.72, h * 0.62, 0.012], [x, h * 0.44, b - 0.004]);
      for (let v = -2; v <= 2; v++)
        wall.box(PAINTS.woodDark, [0.011, h * 0.62, 0.012], [x + v * bay * 0.15, h * 0.44, b + 0.006]);
      wall.box(PAINTS.woodDark, [bay * 0.72, 0.012, 0.012], [x, h * 0.44, b + 0.007]);
    }
    // The brackets under the eaves, three steps out.
    for (const [out, at, p] of [
      [0.05, h + 0.012, PAINTS.plaster],
      [0.11, h + 0.04, PAINTS.red],
      [0.19, h + 0.068, PAINTS.redDark],
    ] as const)
      wall.box(p, [2 * (b + out), 0.03, 0.06], [0, at, b + out - 0.03]);
    // The gallery of an upper story, on the roof below.
    if (i > 0) {
      const r = b + 0.1;
      wall.box(PAINTS.woodDark, [2 * r, 0.02, 0.1], [0, 0.0, r - 0.05]);
      for (const at of [0.045, 0.085]) wall.box(PAINTS.red, [2 * r + 0.05, 0.014, 0.014], [0, at, r]);
      for (let k = 0; k < 6; k++) wall.box(PAINTS.red, [0.014, 0.095, 0.014], [-r + (k / 6) * 2 * r, 0.045, r]);
    }
    for (const turn of TURNS) j.take(wall.copy(), m.makeRotationY(turn).setPosition(0, y, 0));
    lights.push([-b - 0.16, y + h * 0.45, b + 0.2]);
    const last = i === STORIES.length - 1;
    const next = STORIES[i + 1];
    const eaves = y + h + 0.06;
    const height = last ? 0.36 : 0.17;
    tiledRoof(
      j,
      { eave: b + OVERHANG, inner: last ? 0.035 : (next as [number, number])[0] + 0.03, height, lift: 0.075 },
      [0, eaves, 0],
      snow,
      i + 1,
    );
    y = eaves + height + (last ? 0 : 0.005);
  });
  // The spire (sōrin): its base, the bowl, the nine rings, the water flame, the jewel.
  j.box(PAINTS.bronze, [0.15, 0.08, 0.15], [0, y + 0.02, 0]);
  j.add(PAINTS.bronze, new SphereGeometry(0.075, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), [0, y + 0.06, 0]);
  j.add(PAINTS.bronze, new CylinderGeometry(0.012, 0.018, 0.74, 8), [0, y + 0.45, 0]);
  for (let k = 0; k < 9; k++) {
    const r = 0.068 - k * 0.0035;
    j.add(PAINTS.gold, new CylinderGeometry(r, r, 0.014, 16), [0, y + 0.2 + k * 0.047, 0]);
  }
  for (const turn of [0, Math.PI / 2])
    j.add(PAINTS.gold, new CylinderGeometry(0.001, 0.05, 0.13, 4), [0, y + 0.7, 0], [0, turn, 0], [1, 1, 0.25]);
  j.add(PAINTS.gold, new SphereGeometry(0.026, 12, 8), [0, y + 0.79, 0]);
  j.add(PAINTS.gold, new SphereGeometry(0.018, 10, 8), [0, y + 0.84, 0], [0, 0, 0], [1, 1.5, 1]);
  return { height: y + 0.87, lights };
}

/** The torii's size: between its pillars, its height over the water. */
export const TORII = { span: 2.15, height: 2.5 };

/**
 * The great torii along x, its foot at y = 0, the water `depth` above it: two pillars like trunks, each braced by two
 * legs with their caps; the tie beam and its wedges; the double lintel, black over vermilion, curving up at its ends;
 * the plaque; a straw rope across it with its paper streamers.
 */
export function torii(j: Joinery, depth: number, snow: number): void {
  const { span, height } = TORII;
  const half = span / 2;
  const top = depth + height * 0.86;
  const tie = depth + height * 0.63;
  for (const side of [-1, 1]) {
    const x = side * half;
    // The pillar: a trunk, wider at its foot, leaning in a little.
    const trunk = tube(
      [0, 0.25, 0.5, 0.75, 1].map((u) => new Vector3(x - side * 0.05 * u, top * u, 0)),
      (u) => 0.155 - 0.045 * u,
      16,
    );
    j.add(PAINTS.red, trunk);
    for (const z of [-0.52, 0.52]) {
      const legH = depth + height * 0.4;
      j.add(PAINTS.red, new CylinderGeometry(0.068, 0.085, legH, 12), [x, legH / 2, z]);
      j.box(PAINTS.black, [0.24, 0.035, 0.24], [x, legH + 0.045, z]);
      j.box(PAINTS.red, [0.17, 0.05, 0.17], [x, legH + 0.005, z]);
      if (snow) j.add(PAINTS.snow, snowRidge(0.24, 0.22, 0.055 * snow, 0, 5 + z), [x, legH + 0.06, z]);
      j.add(PAINTS.black, new CylinderGeometry(0.09, 0.094, 0.13, 12), [x, depth + 0.03, z]);
    }
    for (const y of [depth + height * 0.13, depth + height * 0.33]) {
      j.box(PAINTS.red, [0.075, 0.075, 1.24], [x, y, 0]);
      for (const z of [-0.63, 0.63]) j.box(PAINTS.gold, [0.08, 0.08, 0.018], [x, y, z]);
    }
    j.add(PAINTS.black, new CylinderGeometry(0.162, 0.168, 0.17, 16), [x, depth + 0.05, 0]);
    // The ring under the lintel, the wedges of the tie beam.
    j.add(PAINTS.red, new CylinderGeometry(0.15, 0.125, 0.07, 16), [x - side * 0.05, top - 0.02, 0]);
    for (const w of [-1, 1])
      j.box(PAINTS.black, [0.05, 0.075, 0.12], [x - side * 0.035 + w * 0.13, tie + 0.075, 0], [0, 0, w * 0.12]);
  }
  j.box(PAINTS.red, [span + 0.62, 0.15, 0.1], [0, tie, 0]);
  for (const side of [-1, 1]) j.box(PAINTS.gold, [0.02, 0.16, 0.11], [side * (half + 0.315), tie, 0]);
  j.add(PAINTS.red, curvedBeam(span + 0.8, 0.11, 0.17, 0.09), [0, top + 0.06, 0]);
  j.add(PAINTS.red, curvedBeam(span + 0.98, 0.05, 0.22, 0.12), [0, top + 0.135, 0]);
  j.add(PAINTS.black, curvedBeam(span + 1.12, 0.09, 0.3, 0.17), [0, top + 0.2, 0]);
  if (snow) j.add(PAINTS.snow, snowRidge(span + 1.06, 0.3, 0.085 * snow, 0.15, 3), [0, top + 0.242, 0]);
  if (snow) j.add(PAINTS.snow, snowRidge(span + 0.5, 0.1, 0.04 * snow, 0, 9), [0, tie + 0.075, 0]);
  // The strut and the plaque, dark blue framed in gold.
  j.box(PAINTS.red, [0.1, top - tie, 0.085], [0, (top + tie) / 2, 0]);
  const plaque = (top + tie) / 2 + 0.02;
  j.box(PAINTS.gold, [0.27, 0.36, 0.04], [0, plaque, 0.065], [-0.12, 0, 0]);
  j.box(PAINTS.black, [0.21, 0.3, 0.03], [0, plaque, 0.078], [-0.12, 0, 0]);
  for (const [w, h, x, y] of [
    [0.09, 0.012, 0, 0.09],
    [0.012, 0.15, 0, 0.03],
    [0.11, 0.012, 0, 0.02],
    [0.08, 0.012, 0, -0.06],
    [0.012, 0.05, -0.035, -0.09],
    [0.012, 0.05, 0.035, -0.09],
  ] as const)
    j.box(PAINTS.gold, [w, h, 0.012], [x, plaque + y, 0.093 - y * 0.12], [-0.12, 0, 0]);
  // The straw rope, sagging, thick in its middle, and its streamers (shide).
  const sag = (x: number) => tie - 0.17 - 0.16 * (1 - (x / half) ** 2);
  const rope = new CatmullRomCurve3(
    [-1, -0.6, -0.2, 0.2, 0.6, 1].map((u) => new Vector3(u * (half - 0.1), sag(u * half), 0.06)),
  ).getPoints(26);
  j.add(
    PAINTS.straw,
    tube(rope, (u) => 0.03 + 0.032 * Math.sin(Math.PI * u), 8),
  );
  for (const x of [-0.62, -0.21, 0.21, 0.62]) {
    let y = sag(x) - 0.05;
    for (let k = 0; k < 3; k++) {
      j.box(PAINTS.paper, [0.07, 0.075, 0.006], [x + (k % 2 ? 0.035 : 0), y - 0.03, 0.085 + k * 0.008], [0.06, 0, 0.1]);
      y -= 0.062;
    }
    if (Math.abs(x) < 0.3) continue;
    j.add(PAINTS.straw, new CylinderGeometry(0.012, 0.035, 0.12, 7), [x * 0.62, sag(x * 0.62) - 0.09, 0.07]);
  }
}

/** A bronze finial (giboshi) on a post's top, at y = 0. */
export function finial(): LatheGeometry {
  const profile = [
    [0, 0],
    [0.05, 0],
    [0.052, 0.025],
    [0.036, 0.04],
    [0.05, 0.062],
    [0.056, 0.088],
    [0.046, 0.115],
    [0.02, 0.142],
    [0, 0.165],
  ].map(([x, y]) => new Vector2(x, y));
  return new LatheGeometry(profile, 14);
}

/**
 * The arched bridge along +x from `from` (the stage's deck) to `to` (the island): its planks rising in an arc,
 * vermilion railings with bronze finials at their ends, two pairs of legs down to the ground.
 */
export function bridge(j: Joinery, from: Vector3, to: Vector3, ground: number, snow: number): void {
  const length = to.x - from.x;
  const arch = 0.16 + length * 0.12;
  const width = 0.62;
  const n = 16;
  const red = swept(PAINTS.red);
  const at = (t: number) => new Vector3(from.x + length * t, from.y + (to.y - from.y) * t + arch * Math.sin(Math.PI * t), from.z);
  for (let i = 0; i < n; i++) {
    const a = at(i / n);
    const b = at((i + 1) / n);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const tilt = Math.atan2(b.y - a.y, b.x - a.x);
    const step = a.distanceTo(b);
    j.box(i % 2 ? PAINTS.wood : PAINTS.woodDark, [step * 0.94, 0.04, width], [mid.x, mid.y, mid.z], [0, 0, tilt]);
    if (snow) j.box(PAINTS.snow, [step * 0.98, 0.018, width * 0.8], [mid.x, mid.y + 0.026, mid.z], [0, 0, tilt]);
    for (const side of [-1, 1]) {
      const z = mid.z + side * (width / 2 - 0.02);
      j.box(red, [step + 0.012, 0.07, 0.05], [mid.x, mid.y - 0.03, mid.z + side * (width / 2 + 0.01)], [0, 0, tilt]);
      j.box(red, [step + 0.012, 0.036, 0.05], [mid.x, mid.y + 0.3, z], [0, 0, tilt]);
      j.box(red, [step + 0.012, 0.02, 0.03], [mid.x, mid.y + 0.19, z], [0, 0, tilt]);
      // Snow left on the middle of the hand rails, narrower than they are.
      if (snow && i > 2 && i < n - 3) j.box(PAINTS.snow, [step + 0.012, 0.02, 0.036], [mid.x, mid.y + 0.326, z], [0, 0, tilt]);
      if (i % 3 === 1) j.box(red, [0.034, 0.3, 0.034], [mid.x, mid.y + 0.15, z]);
    }
  }
  for (const t of [0, 1]) {
    const q = at(t);
    for (const side of [-1, 1]) {
      const z = q.z + side * (width / 2 - 0.02);
      j.box(PAINTS.red, [0.07, 0.44, 0.07], [q.x, q.y + 0.17, z]);
      j.box(PAINTS.black, [0.078, 0.05, 0.078], [q.x, q.y + 0.4, z]);
      j.add(PAINTS.gold, finial(), [q.x, q.y + 0.41, z]);
    }
  }
  for (const t of [0.28, 0.72]) {
    const q = at(t);
    for (const side of [-1, 1]) {
      const h = q.y - ground;
      j.add(PAINTS.red, new CylinderGeometry(0.04, 0.05, h, 10), [q.x, ground + h / 2, q.z + side * (width / 2 - 0.06)]);
    }
    j.add(PAINTS.red, new BoxGeometry(0.06, 0.05, width + 0.06), [q.x, q.y - 0.09, q.z]);
  }
}
