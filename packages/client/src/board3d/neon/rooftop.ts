/**
 * What stands on our own roof (PLAN-AA), around the battlefields: on the technical ledge beyond the far edge, machines
 * with their fans, a tank, masts, dishes, the pipes that run between them, and the pad's two neon signs; a rail with its
 * tube of light down each side. Nothing rises on the near side. All of it stands in the scene's lights and casts their
 * shadows on the deck.
 */
import { BoxGeometry, type BufferGeometry, ConeGeometry, CylinderGeometry, Mesh, SphereGeometry, Vector3 } from "three";
import { Joinery, merged, painted, placed, tube } from "../common/kit";
import { hash } from "../common/noise";
import type { Air } from "./air";
import type { Vent } from "./districts";
import type { NeonPlan } from "./plan";
import { type Sheen, sideColor } from "./sheen";
import type { TrainLight } from "./surface";
import { extent, type Tubes } from "./tubes";
import { lit, metalwork, PAINTS } from "./works";

/** The rail's posts: how far apart (the train's light is cut by them: `surface.ts`), how high its tube. */
const POST = 1.3;
export const RAIL_TOP = 0.28;

/** The pad's signs: their words, where their middle is from the roof's far corners, their size. */
export const PAD_SIGNS = {
  left: { text: "ネオン", at: 3.2, size: 0.62, color: "#ff2f9c" },
  right: { text: "PAD 88", at: 3.3, size: 0.56, color: "#17d8ff" },
} as const;

export interface Rooftop {
  mesh: Mesh;
  fans: Mesh[];
  /** The masts' red lights. */
  beacons: Vector3[];
  update(time: number): void;
  dispose(): void;
}

export function createRooftop(o: {
  plan: NeonPlan;
  air: Air;
  sheen: Sheen;
  train: TrainLight;
  tubes: Tubes;
  vents: Vent[];
}): Rooftop {
  const { plan, tubes, vents } = o;
  const { roof, stage, deck } = plan;
  const works = new Joinery();
  const y = deck;
  const back = roof.z0;
  const mid = (roof.x0 + roof.x1) / 2;
  const half = (roof.x1 - roof.x0) / 2;

  // A curb along the far edge, a low one down the sides; the near edge is flat, its front wall lit below it.
  works.box(PAINTS.concrete, [2 * half, 0.1, 0.12], [mid, y + 0.05, back + 0.06]);
  for (const s of [-1, 1])
    works.box(PAINTS.concrete, [0.12, 0.07, roof.z1 - back], [mid + s * (half - 0.06), y + 0.035, (back + roof.z1) / 2]);
  works.box(PAINTS.dark, [2 * half, 1.5, 0.12], [mid, y - 0.76, roof.z1 + 0.05]);
  works.box(PAINTS.steel, [2 * half, 0.07, 0.2], [mid, y - 0.04, roof.z1 + 0.09]);
  works.box(lit(sideColor.left, 1.8), [2 * half - 0.4, 0.03, 0.02], [mid, y - 0.2, roof.z1 + 0.12]);
  for (let i = 0, n = Math.round((2 * half) / 1.1); i < n; i++) {
    const x = mid - half + ((i + 0.5) * 2 * half) / n;
    const on = hash(i, 3) < 0.6;
    works.box(
      on ? lit(hash(i, 4) < 0.6 ? "#ffc27a" : "#a8dcff", 0.8) : PAINTS.black,
      [0.86, 0.36, 0.02],
      [x, y - 0.62, roof.z1 + 0.12],
    );
  }

  // The rails down the sides, and along the far edge where nothing stands.
  const posts = (x: number) => {
    for (let k = Math.ceil(back / POST - 0.5); (k + 0.5) * POST < roof.z1 - 0.1; k++)
      works.box(PAINTS.steel, [0.045, RAIL_TOP - y, 0.045], [x, (RAIL_TOP + y) / 2, (k + 0.5) * POST]);
  };
  const { x: rx0, y: rz0, z: rx1, w: rz1 } = o.sheen.uniforms.uRails.value;
  posts(rx0);
  posts(rx1);
  tubes.line([new Vector3(rx0, RAIL_TOP, rz1), new Vector3(rx0, RAIL_TOP, rz0)], 0.024, sideColor.left);
  tubes.line([new Vector3(rx1, RAIL_TOP, rz1), new Vector3(rx1, RAIL_TOP, rz0)], 0.024, sideColor.right);
  tubes.line([new Vector3(rx0, 0.12, rz0), new Vector3(rx1, 0.12, rz0)], 0.02, sideColor.far);

  // The lights that run along the pad's border, as on a landing strip.
  const dome = (x: number, z: number, k: number, c: string) => {
    works.add(PAINTS.steel, new CylinderGeometry(0.055, 0.065, 0.03, 10), [x, y + 0.015, z]);
    tubes.add(new SphereGeometry(0.035, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, y + 0.028, z), c, k, 3);
  };
  const rows = Math.round((stage.z1 - stage.z0) / 1.15);
  for (let i = 0; i <= rows; i++) {
    const z = stage.z0 + (i * (stage.z1 - stage.z0)) / rows;
    dome(stage.x0 - 0.09, z, 1 - i / rows, "#22e4ff");
    dome(stage.x1 + 0.09, z, 1 - i / rows, "#ff3fa8");
  }

  // The ledge's machines, in clusters around the signs. (Its middle hides behind the opponent's portrait.)
  const ledge = back + 0.5;
  const fanAt: Vector3[] = [];
  const machine = (x: number, w: number, fansOn: number) => {
    works.box(PAINTS.grey, [w, 0.42, 0.6], [x, y + 0.25, ledge]);
    works.box(PAINTS.dark, [w + 0.05, 0.05, 0.66], [x, y + 0.03, ledge]);
    works.box(PAINTS.dark, [w + 0.03, 0.035, 0.63], [x, y + 0.47, ledge]);
    for (let k = 0; k < Math.round(w / 0.09); k++)
      works.box(PAINTS.dark, [0.03, 0.27, 0.02], [x - w / 2 + 0.06 + k * 0.09, y + 0.25, ledge + 0.3]);
    for (let k = 0; k < fansOn; k++) {
      const fx = x + ((k - (fansOn - 1) / 2) * w) / fansOn;
      works.add(PAINTS.steel, new CylinderGeometry(0.25, 0.27, 0.07, 18, 1, true), [fx, y + 0.52, ledge]);
      works.add(PAINTS.black, new CylinderGeometry(0.24, 0.24, 0.01, 18), [fx, y + 0.49, ledge]);
      for (const a of [0, Math.PI / 2]) works.box(PAINTS.steel, [0.5, 0.012, 0.014], [fx, y + 0.555, ledge], [0, a, 0]);
      fanAt.push(new Vector3(fx, y + 0.525, ledge));
    }
    works.box(lit("#5dff6a", 3), [0.03, 0.03, 0.01], [x + w / 2 - 0.08, y + 0.38, ledge + 0.312]);
    works.box(lit("#ff3030", 3), [0.03, 0.03, 0.01], [x + w / 2 - 0.15, y + 0.38, ledge + 0.312]);
  };
  const fromLeft = (d: number) => mid - half + d;
  const fromRight = (d: number) => mid + half - d;
  machine(fromLeft(5.75), 1.45, 2);
  machine(fromRight(5.85), 1.45, 2);

  // A water tank in the left corner, a taller one and a hut's vents in the right one.
  const tank = (x: number, r: number, h: number) => {
    works.add(PAINTS.rust, new CylinderGeometry(r, r, h, 20), [x, y + 0.12 + h / 2, ledge - 0.02]);
    for (const k of [0.1, 0.5, 0.9])
      works.add(PAINTS.steel, new CylinderGeometry(r + 0.012, r + 0.012, 0.03, 20), [x, y + 0.12 + h * k, ledge - 0.02]);
    works.add(PAINTS.dark, new ConeGeometry(r + 0.03, 0.16, 20), [x, y + 0.2 + h, ledge - 0.02]);
    works.box(PAINTS.dark, [r * 1.7, 0.12, r * 1.7], [x, y + 0.06, ledge - 0.02]);
  };
  tank(fromLeft(0.62), 0.36, 0.56);
  tank(fromRight(0.6), 0.3, 0.46);
  tank(fromRight(1.3), 0.22, 0.6);

  // The signs, on their frames.
  for (const [sign, x] of [
    [PAD_SIGNS.left, fromLeft(PAD_SIGNS.left.at)],
    [PAD_SIGNS.right, fromRight(PAD_SIGNS.right.at)],
  ] as const) {
    const { w } = extent({ text: sign.text, size: sign.size });
    const at = new Vector3(x, y + 0.2 + sign.size / 2, back + 0.34);
    tubes.sign({
      text: sign.text,
      at,
      turn: 0,
      size: sign.size,
      color: sign.color,
      thick: 0.055,
      mood: sign === PAD_SIGNS.left ? 0 : 1,
    });
    for (const s of [-0.5, 0, 0.5])
      works.box(PAINTS.steel, [0.05, sign.size + 0.34, 0.05], [x + s * (w + 0.1), y + (sign.size + 0.34) / 2, back + 0.26]);
    for (const s of [0.06, sign.size * 0.5 + 0.18, sign.size + 0.28])
      works.box(PAINTS.steel, [w + 0.24, 0.035, 0.035], [x, y + s, back + 0.27]);
    for (const s of [-0.5, 0.5])
      works.box(PAINTS.steel, [0.04, 0.04, 0.5], [x + s * (w + 0.1), y + 0.26, back + 0.08], [0.7, 0, 0]);
  }

  // Pipes along the ledge, their joints, a valve; cables on the deck.
  for (const [k, r] of [0.05, 0.035, 0.035].entries()) {
    const z = stage.z0 - 0.09 - k * 0.1;
    works.add(
      k ? PAINTS.dark : PAINTS.steel,
      new CylinderGeometry(r, r, 2 * half - 1.6, 8),
      [mid, y + 0.06 + r, z],
      [0, 0, Math.PI / 2],
    );
    for (let i = 0; i < 13; i++)
      works.box(
        PAINTS.steel,
        [0.04, 0.05 + 2 * r, 2 * r + 0.03],
        [mid - half + 1.2 + (i * (2 * half - 2.4)) / 12, y + 0.05 + r, z],
      );
  }
  const cable = (points: [number, number][]) =>
    works.add(
      PAINTS.rubber,
      tube(
        points.map(([px, pz]) => new Vector3(px, y + 0.018, pz)),
        0.018,
        5,
      ),
    );
  cable([
    [fromLeft(0.42), stage.z0 + 0.2],
    [fromLeft(0.5), -3.4],
    [fromLeft(0.4), -0.6],
    [fromLeft(0.52), 2.2],
    [fromLeft(0.44), roof.z1 - 0.3],
  ]);
  cable([
    [fromRight(0.5), stage.z0 + 0.1],
    [fromRight(0.4), -2.4],
    [fromRight(0.54), 1.4],
    [fromRight(0.42), roof.z1 - 0.2],
  ]);

  // Masts with their red lights, a dish.
  const beacons: Vector3[] = [];
  for (const [x, h] of [
    [fromLeft(1.36), 1.15],
    [fromRight(1.9), 0.95],
  ] as const) {
    works.box(PAINTS.steel, [0.035, h, 0.035], [x, y + h / 2, back + 0.2]);
    for (let k = 0; k < 3; k++)
      works.box(PAINTS.steel, [0.34 - k * 0.08, 0.018, 0.018], [x, y + h * (0.55 + k * 0.14), back + 0.2]);
    const tip = new Vector3(x, y + h + 0.02, back + 0.2);
    tubes.add(new SphereGeometry(0.035, 7, 5).translate(tip.x, tip.y, tip.z), "#ff1c1c", 0.5, 3);
    beacons.push(tip);
  }
  for (const [x, s] of [
    [fromLeft(6.85), 0.26],
    [fromRight(6.95), 0.22],
  ] as const) {
    works.box(PAINTS.steel, [0.04, 0.3, 0.04], [x, y + 0.15, ledge]);
    works.add(
      PAINTS.white,
      new SphereGeometry(s, 14, 5, 0, Math.PI * 2, 0, 1.05),
      [x, y + 0.42, ledge],
      [Math.PI - 0.8, 0.5, 0],
      [1, 0.55, 1],
    );
  }
  // Vents that breathe steam.
  for (const x of [fromLeft(4.72), fromRight(4.75)]) {
    works.add(PAINTS.steel, new CylinderGeometry(0.1, 0.12, 0.3, 12), [x, y + 0.15, ledge + 0.1]);
    works.add(PAINTS.dark, new ConeGeometry(0.16, 0.09, 12), [x, y + 0.36, ledge + 0.1]);
    vents.push([x, y + 0.4, ledge + 0.1, 0.7]);
  }

  const geometry = works.build();
  const material = metalwork(o.air, o.sheen, o.train);
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const blades = fanBlades();
  const fans = fanAt.map((at) => {
    const fan = new Mesh(blades, material);
    fan.position.copy(at);
    return fan;
  });
  return {
    mesh,
    fans,
    beacons,
    update(time) {
      fans.forEach((f, i) => {
        f.rotation.y = time * (7 + 1.7 * (i % 3)) + i;
      });
    },
    dispose() {
      geometry.dispose();
      blades.dispose();
      material.dispose();
    },
  };
}

function fanBlades(): BufferGeometry {
  const parts: BufferGeometry[] = [new CylinderGeometry(0.045, 0.045, 0.03, 8)];
  for (let k = 0; k < 5; k++) {
    const a = (k * Math.PI * 2) / 5;
    parts.push(placed(new BoxGeometry(0.17, 0.008, 0.085), [Math.cos(a) * 0.125, 0, -Math.sin(a) * 0.125], [0.35, a, 0]));
  }
  return painted(merged(parts), PAINTS.steel);
}
