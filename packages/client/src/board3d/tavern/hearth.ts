/**
 * The great hearth (PLAN-AB): a chimney of rough masonry standing in the hall's far left corner, turned towards the table
 * and us. A low arch of dressed stones over its mouth, a mantel hewn from one oak, candles and tankards on it, a shield
 * and two swords on the breast above; in the mouth, fire dogs, a cauldron on its crane, logs that burn (`fire.ts`).
 */
import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { ArenaMaterial } from "../assets";
import { Joinery, merged, type Paint, tube } from "../common/kit";
import { tiledMaterial } from "../common/materials";
import { hash } from "../common/noise";
import { type Candles, wax } from "./candles";
import { ball, block, GRAIN, PAINTS, paint, post, tankard, tinted, turned } from "./kit";
import { FLOOR, type TavernPlan } from "./plan";
import { dress, type Room } from "./room";

/** The hearthstone's height; the mouth: half its width, where its arch springs, its crown; the chimney's half width, its depth. */
const STONE = 0.24;
const MOUTH = { w: 1.24, spring: 1.52, crown: 1.96 } as const;
const BODY = { w: 2.05, d: 1.6 } as const;
const MANTEL = 2.2;
/** The fire's middle, behind the mouth. */
const FIRE_Z = -0.66;

/** UVs of a piece of masonry: the wall's own courses, whatever the piece (its place in the chimney, in units). */
function coursed(g: BufferGeometry): BufferGeometry {
  const at = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const uv = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) {
    const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const flat = ay > ax && ay > az;
    uv.set([ax > az && !flat ? at.getZ(i) + 0.7 : at.getX(i), flat ? at.getZ(i) : at.getY(i)], i * 2);
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  return g;
}

/** The mantel's front edge from one end to the other, for what hangs along it. */
export function mantelEdge(plan: TavernPlan): Vector3[] {
  const to = new Matrix4().makeRotationY(plan.hearth.turn).setPosition(plan.hearth.x, FLOOR, plan.hearth.z);
  return Array.from({ length: 25 }, (_, i) => {
    const u = i / 24;
    // Three swags between four nails.
    return new Vector3(
      (u - 0.5) * (BODY.w * 2 + 0.5),
      MANTEL + 0.2 - 0.17 * Math.abs(Math.sin(u * 3 * Math.PI)),
      0.44,
    ).applyMatrix4(to);
  });
}

export interface Hearth {
  mesh: Mesh;
  /** The fire's foot, on the plan. */
  foot: Vector3;
  /** The lamp inside, which lights its walls: it breathes with the fire. */
  glow: number;
  dispose(): void;
}

export function createHearth(o: {
  plan: TavernPlan;
  works: Joinery;
  room: Room;
  candles: Candles;
  material: ArenaMaterial | undefined;
}): Hearth {
  const { plan, room, candles } = o;
  const to = new Matrix4().makeRotationY(plan.hearth.turn).setPosition(plan.hearth.x, FLOOR, plan.hearth.z);
  const place = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(to);
  const w = new Joinery();

  // The masonry: two piers, the wall over the arch, the breast narrowing upwards.
  const wall: BufferGeometry[] = [];
  const pier = BODY.w - MOUTH.w;
  for (const s of [-1, 1])
    wall.push(coursed(new BoxGeometry(pier, MANTEL, BODY.d).translate(s * (MOUTH.w + pier / 2), MANTEL / 2, -BODY.d / 2)));
  const over = new Shape();
  over.moveTo(-MOUTH.w, MOUTH.spring);
  over.lineTo(-MOUTH.w, MANTEL);
  over.lineTo(MOUTH.w, MANTEL);
  over.lineTo(MOUTH.w, MOUTH.spring);
  over.quadraticCurveTo(0, 2 * MOUTH.crown - MOUTH.spring, -MOUTH.w, MOUTH.spring);
  const front = new ExtrudeGeometry(over, { depth: 0.42, bevelEnabled: false, curveSegments: 14 });
  wall.push(coursed(front.translate(0, 0, -0.42)));
  const tall = 2.7;
  const breast = new BoxGeometry(BODY.w * 2 - 0.1, tall, BODY.d - 0.1, 1, 4, 1);
  {
    const at = breast.getAttribute("position");
    for (let i = 0; i < at.count; i++) {
      const u = Math.min(1, Math.max(0, ((at.getY(i) + tall / 2) / tall) * 1.25));
      const k = 1 - 0.5 * u ** 0.85;
      at.setX(i, at.getX(i) * k);
      at.setZ(i, (at.getZ(i) + (BODY.d - 0.1) / 2) * (1 - 0.42 * u) - (BODY.d - 0.1) / 2);
    }
    breast.computeVertexNormals();
  }
  wall.push(coursed(breast.translate(0, MANTEL + 0.2 + tall / 2, -BODY.d / 2 - 0.02)));
  const masonry = merged(wall).applyMatrix4(to);
  const material = tiledMaterial(o.material, o.material?.tile ?? 2.6, "#c9b8a2") as MeshStandardMaterial;
  material.envMapIntensity = 0.5;
  const flat = { uMouth: { value: place(0, 0, 0) } };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, flat);
    shader.fragmentShader = `uniform vec3 uMouth;\n${shader.fragmentShader.replace(
      "#include <color_fragment>",
      /* glsl */ `#include <color_fragment>
  {
    // Centuries of smoke: black above the mouth, thinning upwards and to the sides.
    vec2 sAt = vec2(dot(vPlace.xz - uMouth.xz, vec2(uFireOut.y, -uFireOut.x)), vPlace.y - uMouth.y);
    float sNoise = texture2D(uNoise, sAt * vec2(0.16, 0.05)).r + 0.4 * texture2D(uNoise, sAt * 0.3).b;
    float soot = smoothstep(1.7, 0.5, abs(sAt.x)) * smoothstep(1.2, 2.1, sAt.y) * smoothstep(4.6, 2.0, sAt.y + (sNoise - 0.7) * 1.6);
    diffuseColor.rgb *= mix(1.0, 0.2, clamp(soot * (0.5 + sNoise), 0.0, 0.95));
  }`,
    )}`;
  };
  material.customProgramCacheKey = () => "tavern-masonry";
  dress(material, room);
  const mesh = new Mesh(masonry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // The arch's dressed stones, the corners'.
  const dressed = tinted(PAINTS.stone, "#93836c");
  const arch: Vector3[] = [];
  for (let i = 0; i <= 13; i++) {
    const u = i / 13;
    const x = -MOUTH.w + 2 * MOUTH.w * u;
    arch.push(new Vector3(x, MOUTH.spring + 4 * (MOUTH.crown - MOUTH.spring) * u * (1 - u), 0));
  }
  for (let i = 0; i < 13; i++) {
    const [a, b] = [arch[i] as Vector3, arch[i + 1] as Vector3];
    const turn = Math.atan2(b.y - a.y, b.x - a.x);
    const key = i === 6;
    const h = key ? 0.42 : 0.33 + 0.03 * hash(i, 1);
    const p = tinted(dressed, `hsl(${32 + 8 * hash(i, 3)}, 16%, ${43 + 12 * hash(i, 2)}%)`);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    block(
      w,
      p,
      [a.distanceTo(b) * 1.04 + 0.03, h, 0.5],
      [mid.x - Math.sin(turn) * h * 0.5, mid.y + Math.cos(turn) * h * 0.5, key ? -0.17 : -0.2],
      [0, 0, turn],
    );
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const long = i % 2 ? 0.3 : 0.46;
      const p = tinted(dressed, `hsl(${30 + 10 * hash(i, s + 4)}, 15%, ${40 + 13 * hash(i, s + 5)}%)`);
      block(w, p, [long, 0.345, 0.5], [s * (BODY.w - long / 2 + 0.03), 0.18 + i * 0.36, -0.21]);
      const inner = i % 2 ? 0.34 : 0.22;
      if (i < 4) block(w, p, [inner, 0.345, 0.5], [s * (MOUTH.w + inner / 2 - 0.02), 0.18 + i * 0.36, -0.215]);
    }
  // The hearthstone, before and inside; its back and sides, black.
  block(w, tinted(PAINTS.stone, "#6d6254"), [BODY.w * 2 + 0.3, STONE, 0.8], [0, STONE / 2, 0.36]);
  block(w, tinted(PAINTS.stone, "#7b6e5c"), [BODY.w * 2 + 0.36, 0.06, 0.86], [0, STONE - 0.01, 0.38]);
  block(w, PAINTS.soot, [MOUTH.w * 2, STONE, BODY.d], [0, STONE / 2, -BODY.d / 2]);
  block(w, PAINTS.soot, [MOUTH.w * 2, 3, 0.1], [0, 1.5, -BODY.d + 0.05]);
  for (const s of [-1, 1]) block(w, PAINTS.soot, [0.05, 3, BODY.d], [s * (MOUTH.w - 0.01), 1.5, -BODY.d / 2]);

  // The mantel on its corbels, what stands on it.
  const beam = MANTEL + 0.13;
  block(w, PAINTS.darkOak, [BODY.w * 2 + 0.5, 0.26, 0.66], [0, beam, 0.02]);
  block(w, PAINTS.oak, [BODY.w * 2 + 0.6, 0.05, 0.74], [0, beam + 0.145, 0.04]);
  block(w, PAINTS.oak, [BODY.w * 2 + 0.42, 0.05, 0.6], [0, beam - 0.14, 0.02]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      block(w, PAINTS.darkOak, [0.26, 0.12, 0.34 - i * 0.09], [s * (MOUTH.w + 0.42), beam - 0.2 - i * 0.12, 0.13 - i * 0.045]);
    w.box(PAINTS.iron, [0.09, 0.275, 0.675], [s * 1.95, beam, 0.02]);
  }
  for (let i = 0; i < 9; i++) ball(w, PAINTS.brass, 0.032, [-1.6 + i * 0.4, beam, 0.35], [1, 1, 0.5], undefined, 6);
  const shelf = beam + 0.17;
  const lit: [number, number, number][] = [
    [-1.98, 0.42, 0.2],
    [-1.8, 0.26, 0.28],
    [-1.62, 0.33, 0.14],
    [1.42, 0.28, 0.24],
    [1.6, 0.44, 0.12],
    [1.86, 0.32, 0.22],
  ];
  lit.forEach(([x, h, z], i) => {
    const foot = wax(w, [x, shelf, z], h, 0.055, i);
    candles.light(place(foot.x, foot.y, foot.z), 0.17);
  });
  candles.lamp(place(-1.8, shelf + 0.5, 0.42), { power: 0.95, reach: 3, glow: 0.7 });
  candles.lamp(place(1.63, shelf + 0.52, 0.42), { power: 0.95, reach: 3, glow: 0.7 });
  tankard(w, [-1.2, shelf, 0.2], 0.24, 0.6, true);
  tankard(w, [0.95, shelf, 0.16], 0.22, 2.4);
  tankard(w, [1.12, shelf, 0.27], 0.2, 0.2);
  // A skull with long horns, in the middle: something that once came down the chimney.
  skull(w, 0, shelf + 0.02, 0.16);

  // The shield and the swords, on the breast.
  const lean = -0.12;
  const board = new Joinery();
  for (const s of [-1, 1]) {
    const m = new Joinery();
    m.box(PAINTS.pewter, [0.085, 1.5, 0.02], [0, 0.16, 0]);
    m.box(PAINTS.brass, [0.42, 0.055, 0.05], [0, -0.6, 0]);
    post(m, PAINTS.darkOak, 0.03, 0.03, 0.26, [0, -0.75, 0], undefined, 7);
    ball(m, PAINTS.brass, 0.055, [0, -0.9, 0]);
    board.take(m, new Matrix4().makeRotationZ(s * 0.86).setPosition(0, 0, s * 0.012));
  }
  turned(
    board,
    paint("#6e1712", 0.5),
    [
      [0.56, 0],
      [0.5, 0.05],
      [0.3, 0.11],
      [0, 0.14],
    ],
    [0, 0, 0.03],
    20,
    [Math.PI / 2, 0, 0],
  );
  for (let i = 0; i < 4; i++)
    board.box(
      PAINTS.gold,
      [0.075, 0.44, 0.02],
      [Math.sin((i * Math.PI) / 2) * 0.33, Math.cos((i * Math.PI) / 2) * 0.33, 0.115],
      [0, 0, (-i * Math.PI) / 2],
    );
  board.add(PAINTS.brass, new TorusGeometry(0.55, 0.035, 6, 26), [0, 0, 0.035]);
  ball(board, PAINTS.brass, 0.12, [0, 0, 0.14], [1, 1, 0.7]);
  w.take(board, new Matrix4().makeRotationX(lean).setPosition(0, MANTEL + 1.12, -0.1));

  // The fire dogs, the crane and its cauldron, the logs on their bed.
  for (const s of [-1, 1]) {
    const x = s * 0.74;
    turned(
      w,
      PAINTS.iron,
      [
        [0.07, 0],
        [0.03, 0.05],
        [0.03, 0.42],
        [0.05, 0.46],
        [0.025, 0.5],
      ],
      [x, STONE, -0.02],
      8,
    );
    ball(w, PAINTS.brass, 0.075, [x, STONE + 0.56, -0.02], undefined, undefined, 10);
    w.box(PAINTS.iron, [0.05, 0.05, 1.1], [x, STONE + 0.16, -0.55]);
  }
  const hook = new Vector3(0.7, 1.12, -0.42);
  w.box(PAINTS.iron, [0.045, 1.5, 0.045], [MOUTH.w - 0.09, STONE + 0.75, -0.5]);
  w.box(PAINTS.iron, [0.6, 0.045, 0.045], [MOUTH.w - 0.36, STONE + 1.42, -0.45], [0, 0.15, 0]);
  w.box(PAINTS.iron, [0.018, 0.5, 0.018], [hook.x, hook.y + 0.32, hook.z]);
  turned(
    w,
    PAINTS.iron,
    [
      [0, 0],
      [0.15, 0.02],
      [0.25, 0.12],
      [0.27, 0.24],
      [0.22, 0.36],
      [0.26, 0.4],
      [0.22, 0.4],
      [0.19, 0.34],
      [0, 0.33],
    ],
    [hook.x, hook.y - 0.32, hook.z],
    16,
  );
  w.add(PAINTS.iron, new TorusGeometry(0.23, 0.014, 5, 18, Math.PI), [hook.x, hook.y + 0.04, hook.z], [0, 0.4, 0]);
  const ember = (glow: number): Paint => paint("#ff4a10", 0.95, 0, glow, GRAIN.ember);
  const logs: [number, number, number, number, number, number][] = [
    // x, y, z, long, radius, turn
    [-0.05, 0.13, -0.92, 1.7, 0.13, 0.05],
    [0.08, 0.12, -0.42, 1.75, 0.12, -0.08],
    [-0.1, 0.32, -0.7, 1.5, 0.125, 0.22],
    [0.2, 0.44, -0.62, 1.15, 0.1, -0.5],
    [-0.35, 0.47, -0.6, 0.95, 0.09, 0.75],
  ];
  logs.forEach(([x, y, z, long, r, turn], i) => {
    const g = new CylinderGeometry(r * 0.92, r, long, 10, 6);
    const at = g.getAttribute("position");
    for (let k = 0; k < at.count; k++) {
      const n = 1 + 0.16 * (hash(k % 11, Math.floor(at.getY(k) * 9), i) - 0.5);
      at.setX(k, at.getX(k) * n);
      at.setZ(k, at.getZ(k) * n);
    }
    g.computeVertexNormals();
    w.add(ember(5), g, [x, STONE + y, z], [0, turn, Math.PI / 2 + (i > 2 ? 0.16 * (i === 3 ? 1 : -1) : 0)]);
  });
  // The bed of coals.
  for (let i = 0; i < 46; i++) {
    const a = hash(i, 21) * 2 * Math.PI;
    const r = Math.sqrt(hash(i, 22));
    const s = 0.07 + 0.07 * hash(i, 23);
    w.add(
      ember(7),
      new SphereGeometry(s, 6, 4),
      [Math.cos(a) * r * 0.95, STONE + 0.02 + 0.1 * (1 - r), FIRE_Z + Math.sin(a) * r * 0.42],
      [a, r * 3, 0],
      [1.2, 0.7, 1],
    );
  }
  // Inside, the fire lights its own walls; the rest of the hall has it from the room (`uFireAt`).
  const glow = room.lamps.add({ at: place(0, 0.95, -0.55), color: "#ff6a1c", power: 5, reach: 2.7, glow: 0 });

  // Firewood stacked beside it, the irons on their stand.
  for (let i = 0; i < 12; i++) {
    const row = i < 5 ? 0 : i < 9 ? 1 : 2;
    const k = row === 0 ? i : row === 1 ? i - 5 : i - 9;
    post(
      w,
      i % 3 ? PAINTS.oak : PAINTS.pine,
      0.115,
      0.12,
      0.82,
      [-BODY.w - 0.42, 0.12 + row * 0.205, -0.05 - (k + row * 0.5) * 0.235],
      [0, 0, Math.PI / 2],
      8,
    );
  }
  const stand: [number, number] = [BODY.w - 0.1, 0.62];
  turned(
    w,
    PAINTS.iron,
    [
      [0.16, 0],
      [0.15, 0.03],
      [0.02, 0.05],
      [0.02, 0.8],
      [0.05, 0.84],
      [0, 0.88],
    ],
    [stand[0], STONE, stand[1]],
    10,
  );
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1;
    w.box(
      PAINTS.iron,
      [0.018, 0.68, 0.018],
      [stand[0] + Math.cos(a) * 0.09, STONE + 0.42, stand[1] + Math.sin(a) * 0.09],
      [0.06, 0, 0.05],
    );
    ball(
      w,
      PAINTS.brass,
      0.028,
      [stand[0] + Math.cos(a) * 0.085, STONE + 0.78, stand[1] + Math.sin(a) * 0.085],
      undefined,
      undefined,
      6,
    );
  }

  o.works.take(w, to);
  return {
    mesh,
    foot: place(0, STONE + 0.02, FIRE_Z),
    glow,
    dispose() {
      masonry.dispose();
      material.dispose();
    },
  };
}

/** A dragon's skull: a long snout, eye sockets, two horns swept back, a row of teeth. */
function skull(w: Joinery, x: number, y: number, z: number): void {
  const bone = PAINTS.bone;
  ball(w, bone, 0.17, [x, y + 0.17, z - 0.05], [1, 0.8, 1.05]);
  ball(w, bone, 0.11, [x, y + 0.1, z + 0.14], [0.9, 0.62, 1.7]);
  ball(w, bone, 0.09, [x, y + 0.04, z + 0.1], [0.95, 0.35, 1.9]);
  for (const s of [-1, 1]) {
    ball(w, PAINTS.black, 0.045, [x + s * 0.085, y + 0.17, z + 0.075], [1, 0.8, 0.7]);
    ball(w, PAINTS.black, 0.018, [x + s * 0.035, y + 0.12, z + 0.31]);
    const horn: Vector3[] = [];
    for (let i = 0; i <= 9; i++) {
      const u = i / 9;
      horn.push(
        new Vector3(x + s * (0.11 + 0.44 * Math.sin(u * 1.7)), y + 0.24 + 0.3 * u + 0.12 * Math.sin(u * 3), z - 0.08 - 0.12 * u),
      );
    }
    w.add(
      tinted(bone, "#8d7650"),
      tube(horn, (u) => 0.045 * (1 - u * 0.85), 7),
    );
    for (let i = 0; i < 4; i++)
      w.box(bone, [0.018, 0.05, 0.018], [x + s * (0.05 + i * 0.006), y + 0.045, z + 0.27 - i * 0.05], [0, 0, Math.PI / 4]);
  }
}
