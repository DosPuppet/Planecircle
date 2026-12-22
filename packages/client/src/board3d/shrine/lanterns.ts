/**
 * The shrine's lanterns (PLAN-X X2, rebuilt in PLAN-Z): paper lanterns (chōchin) ribbed and crested, hanging from iron
 * hooks on the railings' posts, swaying a little; stone ones (kasuga-dōrō) on the headland, the island and the islets;
 * floating ones (tōrō nagashi) drifting on the bay. Each is a lamp of the night (`lamps.ts`): its light falls on the
 * deck, the snow, the cards at the edge, draws out on the water and glows in the mist; its flame wavers. Instanced: a
 * few draw calls in all.
 */
import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { Joinery } from "../common/kit";
import { candle } from "../common/lamps";
import { hash } from "../common/noise";
import { PAINTS, snowRidge } from "./kit";
import type { Night } from "./night";
import type { ShrinePlan, Spot } from "./plan";
import { HOOK, hook, railPosts } from "./stage";

/** The candles' light through the paper. */
const WARM = "#ff9d4d";

/** A paper lantern's body: its widest radius, its height. */
const PAPER = { r: 0.155, h: 0.34 };

/** The crest: three commas chasing each other (mitsudomoe), `s` in radius. */
function tomoe(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  for (let k = 0; k < 3; k++) {
    g.save();
    g.translate(x, y);
    g.rotate((k * 2 * Math.PI) / 3);
    g.beginPath();
    g.arc(0, -s * 0.52, s * 0.3, 0, Math.PI * 2);
    g.fill();
    // Its tail, following the circle.
    g.beginPath();
    g.moveTo(s * 0.26, -s * 0.66);
    g.arc(0, 0, s * 0.95, -Math.PI * 0.36, Math.PI * 0.16);
    g.arc(s * 0.02, -s * 0.04, s * 0.72, Math.PI * 0.12, -Math.PI * 0.28, true);
    g.closePath();
    g.fill();
    g.restore();
  }
}

/** The paper around a lantern: its fibers, its ribs, the black hoops at its ends, a crest on two sides. */
function paperTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = "#f3e3c6";
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 260; i++) {
    const x = hash(i, 1) * 512;
    const y = hash(i, 2) * 256;
    const a = hash(i, 3) * Math.PI;
    const l = 8 + hash(i, 4) * 26;
    g.strokeStyle = hash(i, 5) < 0.5 ? "rgba(255,255,255,0.28)" : "rgba(150,110,60,0.13)";
    g.lineWidth = 1 + hash(i, 6) * 1.4;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 + 4, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  g.fillStyle = "#5e120a";
  for (const x of [0, 256, 512]) tomoe(g, x, 128, 58);
  for (let i = 1; i < 14; i++) {
    g.fillStyle = "rgba(88,52,20,0.42)";
    g.fillRect(0, (i * 256) / 14 - 1.5, 512, 3);
  }
  g.fillStyle = "#0d0907";
  g.fillRect(0, 0, 512, 13);
  g.fillRect(0, 243, 512, 13);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Paper lit by the flame behind it: brightest low in the middle, darker where it turns away. */
function litPaper(map: CanvasTexture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: new Color(WARM),
    emissiveIntensity: 2.3,
    roughness: 0.8,
    side: DoubleSide,
  });
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      /* glsl */ `#include <emissivemap_fragment>
{
  float lFace = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  float lFlame = exp(-pow((vMapUv.y - 0.42) * 2.3, 2.0));
  totalEmissiveRadiance *= (0.22 + 0.95 * lFlame) * (0.4 + 0.75 * lFace);
  #ifdef USE_INSTANCING_COLOR
  totalEmissiveRadiance *= vColor.rgb;
  #endif
}`,
    );
  };
  m.customProgramCacheKey = () => "shrine-paper";
  return m;
}

/** A stone lantern at y = 0: its base, its shaft, its lit house under a hexagonal roof. The middle of its light, in y. */
export function stoneLantern(j: Joinery, at: Vector3, turn: number, scale: number, snow: number): number {
  const s = new Joinery();
  const p = PAINTS.stone;
  s.add(p, new CylinderGeometry(0.17, 0.19, 0.07, 6), [0, 0.035, 0]);
  s.add(p, new CylinderGeometry(0.11, 0.15, 0.06, 6), [0, 0.1, 0]);
  s.add(p, new CylinderGeometry(0.052, 0.062, 0.3, 12), [0, 0.28, 0]);
  s.add(p, new CylinderGeometry(0.068, 0.068, 0.03, 12), [0, 0.29, 0]);
  s.add(p, new CylinderGeometry(0.165, 0.085, 0.07, 6), [0, 0.465, 0]);
  s.add(PAINTS.window, new CylinderGeometry(0.088, 0.088, 0.13, 6), [0, 0.565, 0]);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    s.box(p, [0.03, 0.14, 0.03], [Math.sin(a) * 0.098, 0.565, Math.cos(a) * 0.098], [0, a, 0]);
  }
  s.add(p, new CylinderGeometry(0.11, 0.11, 0.02, 6), [0, 0.632, 0]);
  s.add(p, new CylinderGeometry(0.05, 0.235, 0.105, 6), [0, 0.695, 0]);
  s.add(p, new CylinderGeometry(0.03, 0.042, 0.04, 8), [0, 0.765, 0]);
  s.add(p, new CylinderGeometry(0, 0.04, 0.07, 8), [0, 0.815, 0]);
  if (snow) s.add(PAINTS.snow, new CylinderGeometry(0.062, 0.225, 0.075, 12), [0, 0.722, 0]);
  if (snow) s.add(PAINTS.snow, snowRidge(0.09, 0.09, 0.05, 0, 4), [0, 0.8, 0]);
  j.take(
    s,
    new Matrix4()
      .makeRotationY(turn)
      .scale(new Vector3(scale, scale, scale))
      .setPosition(at),
  );
  return at.y + 0.56 * scale;
}

/** Lanterns on the railings, at most: with the bay's, the spirits' and the windows', no more than `MAX_LAMPS`. */
export const HANGING = 18;

/** The posts that carry one (their numbers along the railings): one in three, fewer around a long table. */
export function lanternPosts(plan: ShrinePlan): { at: [number, number]; i: number }[] {
  const posts = railPosts(plan);
  const every = Math.max(3, Math.ceil(posts.length / HANGING));
  return posts.map((at, i) => ({ at, i })).filter(({ i }) => i % every === 1);
}

export interface Lanterns {
  group: Group;
  /** Where the lanterns glow at rest (the moths circle them). */
  lights: Vector3[];
  update(time: number, waterY: number): void;
  dispose(): void;
}

interface Hanging extends Spot {
  phase: number;
  lamp: number;
}

interface Floating {
  x0: number;
  z: number;
  speed: number;
  phase: number;
  lamp: number;
}

export function createLanterns(o: {
  plan: ShrinePlan;
  /** The painted works: the hooks and the stone lanterns join them. */
  works: Joinery;
  lacquer: MeshStandardMaterial;
  night: Night;
  snow: number;
  /** Floating lanterns, at most. */
  floating: number;
}): Lanterns {
  const { plan, works, lacquer, night } = o;
  const { stage, deck } = plan;
  const group = new Group();
  const cx = (stage.x0 + stage.x1) / 2;
  const map = paperTexture();
  const paper = litPaper(map);

  // Paper lanterns, over the walkway.
  const hanging: Hanging[] = [];
  for (const {
    at: [x, z],
    i,
  } of lanternPosts(plan)) {
    // Inwards: off the nearest side.
    const dx = Math.min(x - stage.x0, stage.x1 - x) < 0.5 ? Math.sign(cx - x) : 0;
    const dz = z - stage.z0 < 0.5 ? 1 : 0;
    const k = HOOK.out / Math.hypot(dx, dz);
    const at = { x: x + dx * k, z: z + dz * k };
    hook(works, [x, z], at, deck);
    const phase = i * 1.7;
    const lamp = night.lamps.add({
      // Its light starts above it, as if the ceiling of a room gave some back: a wider pool on the deck.
      at: { x: at.x, y: deck + HOOK.height + 0.06, z: at.z },
      color: WARM,
      power: 0.95,
      reach: 3.4,
    });
    hanging.push({ ...at, phase, lamp });
  }
  const ribs = 14;
  const profile: Vector2[] = [];
  for (let i = 0; i <= ribs * 2; i++) {
    const t = i / (ribs * 2);
    const r = PAPER.r * (0.5 + 0.5 * Math.sin(Math.PI * (0.06 + 0.88 * t)) ** 0.62) * (i % 2 ? 1 : 0.955);
    profile.push(new Vector2(r, (t - 0.5) * PAPER.h));
  }
  const bodyGeometry = new LatheGeometry(profile, 20);
  const bodies = new InstancedMesh(bodyGeometry, paper, hanging.length);
  const fittings = new Joinery();
  const cap = PAPER.r * 0.66;
  fittings.add(PAINTS.black, new CylinderGeometry(cap, cap * 1.04, 0.035, 18), [0, PAPER.h / 2 + 0.012, 0]);
  fittings.add(PAINTS.black, new CylinderGeometry(cap * 1.04, cap, 0.035, 18), [0, -PAPER.h / 2 - 0.012, 0]);
  fittings.add(PAINTS.gold, new CylinderGeometry(cap * 1.05, cap * 1.05, 0.007, 18), [0, PAPER.h / 2 + 0.002, 0]);
  fittings.add(PAINTS.iron, new CylinderGeometry(0.005, 0.005, 0.1, 5), [0, PAPER.h / 2 + 0.075, 0]);
  fittings.add(PAINTS.gold, new CylinderGeometry(0.012, 0.012, 0.03, 8), [0, -PAPER.h / 2 - 0.045, 0]);
  fittings.add(PAINTS.red, new CylinderGeometry(0.01, 0.022, 0.13, 8), [0, -PAPER.h / 2 - 0.12, 0]);
  if (o.snow) fittings.add(PAINTS.snow, snowRidge(cap * 1.7, cap * 1.7, 0.035, 0, 2), [0, PAPER.h / 2 + 0.028, 0]);
  const fittingGeometry = fittings.build();
  const caps = new InstancedMesh(fittingGeometry, lacquer, hanging.length);

  // Floating lanterns: across the far bay in three lanes (around the islets), a few beside the stage.
  const span = stage.x1 - stage.x0 + 13;
  const lanes = [stage.z0 - 0.85, stage.z0 - 1.45, stage.z0 - 3.5];
  const floats: Floating[] = Array.from({ length: o.floating }, (_, i) => ({
    x0: (span * (i + 0.7 * hash(i, 3))) / Math.max(1, o.floating),
    z: (lanes[i % 3] as number) - 0.25 * hash(i, 7),
    speed: 0.05 + 0.035 * hash(i, 11),
    phase: i * 2.1,
    lamp: night.lamps.add({ at: { x: 0, y: 0, z: 0 }, color: "#ffa95a", power: 0.5, reach: 2.4, glow: 0.8 }),
  }));
  const boxGeometry = new CylinderGeometry(0.15, 0.135, 0.2, 4, 1, true);
  boxGeometry.rotateY(Math.PI / 4);
  boxGeometry.translate(0, 0.13, 0);
  const boxes = new InstancedMesh(boxGeometry, paper, Math.max(1, floats.length));
  boxes.count = floats.length;
  const raft = new Joinery();
  raft.box(PAINTS.wood, [0.27, 0.03, 0.27], [0, 0.014, 0]);
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const)
    raft.box(PAINTS.woodDark, [0.016, 0.22, 0.016], [x * 0.1, 0.13, z * 0.1]);
  const raftGeometry = raft.build();
  const rafts = new InstancedMesh(raftGeometry, lacquer, Math.max(1, floats.length));
  rafts.count = floats.length;

  const moving = [bodies, caps, boxes, rafts];
  for (const mesh of moving) {
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
  }
  const flames = [bodies, boxes].map((mesh) => {
    const color = new InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3).fill(1), 3);
    color.setUsage(DynamicDrawUsage);
    mesh.instanceColor = color;
    return color;
  }) as [InstancedBufferAttribute, InstancedBufferAttribute];
  group.add(...moving);

  // Stone lanterns, their place on the land.
  const { headland, island, islets } = plan.mounds;
  const stones: [number, number, number][] = [
    [headland.x + headland.rx * 0.62, headland.z + headland.rz * 0.36, 1.25],
    [headland.x + headland.rx * 0.2, headland.z - headland.rz * 0.72, 1.1],
    [island.x - island.rx * 0.66, island.z + island.rz * 0.36, 1.1],
    [island.x - island.rx * 0.2, island.z - island.rz * 0.72, 1.05],
    ...islets.map((m): [number, number, number] => [m.x + 0.1, m.z, 0.95]),
  ];
  const stoneLamps = stones.map(([x, z, scale], i) => {
    const y = stoneLantern(works, new Vector3(x, plan.height(x, z) - 0.03, z), 0.4 + i, scale, o.snow);
    return {
      lamp: night.lamps.add({ at: { x, y: y + 0.05, z }, color: WARM, power: 0.8, reach: 2.8, glow: 0.85 }),
      at: new Vector3(x, y, z),
    };
  });

  const m = new Matrix4();
  const q = new Quaternion();
  const turn = new Quaternion();
  const v = new Vector3();
  const one = new Vector3(1, 1, 1);
  const up = new Vector3(0, 1, 0);
  const axis = new Vector3();
  const hang = PAPER.h / 2 + 0.12;
  const update = (t: number, waterY: number) => {
    hanging.forEach((h, i) => {
      // Swaying from its hook, a little more in the gusts.
      const sway = 0.075 * Math.sin(t * 1.1 + h.phase) * (0.6 + 0.4 * Math.sin(t * 0.23 + h.phase));
      q.setFromAxisAngle(axis.set(Math.cos(h.phase), 0, Math.sin(h.phase)), sway);
      v.set(0, -hang, 0).applyQuaternion(q);
      q.multiply(turn.setFromAxisAngle(up, 0.5 * Math.sin(h.phase * 3) + 0.2 * Math.sin(t * 0.31 + h.phase)));
      m.compose(v.add(axis.set(h.x, deck + HOOK.height + hang, h.z)), q, one);
      bodies.setMatrixAt(i, m);
      caps.setMatrixAt(i, m);
      const f = candle(t, h.phase);
      flames[0].setXYZ(i, f, f, f);
      night.lamps.shine(h.lamp, f);
    });
    floats.forEach((f, i) => {
      const x = stage.x0 - 6.5 + ((((f.x0 + f.speed * t) % span) + span) % span);
      const y = waterY + 0.014 * Math.sin(t * 1.3 + f.phase);
      const z = f.z + 0.18 * Math.sin(t * 0.11 + f.phase);
      q.setFromAxisAngle(axis.set(1, 0, 0.4).normalize(), 0.07 * Math.sin(t * 0.9 + f.phase));
      q.multiply(turn.setFromAxisAngle(up, f.phase + 0.12 * t * (i % 2 ? 1 : -1)));
      m.compose(v.set(x, y, z), q, one);
      boxes.setMatrixAt(i, m);
      rafts.setMatrixAt(i, m);
      // Lit and put out at the ends of its way (it comes back at the other one).
      const ends = Math.min(1, Math.max(0, Math.min(x - (stage.x0 - 6.5), stage.x0 - 6.5 + span - x)) / 1.2);
      const s = candle(t, f.phase) * ends;
      flames[1].setXYZ(i, s, s, s);
      night.lamps.move(f.lamp, x, y + 0.2, z);
      night.lamps.shine(f.lamp, s);
    });
    for (const mesh of moving) mesh.instanceMatrix.needsUpdate = true;
    for (const f of flames) f.needsUpdate = true;
    stoneLamps.forEach((s, i) => {
      night.lamps.shine(s.lamp, candle(t, i * 3.1));
    });
  };
  update(0, plan.level);
  return {
    group,
    lights: [...hanging.map((h) => new Vector3(h.x, deck + HOOK.height, h.z)), ...stoneLamps.map((s) => s.at)],
    update,
    dispose() {
      for (const g of [bodyGeometry, fittingGeometry, boxGeometry, raftGeometry]) g.dispose();
      for (const mesh of moving) mesh.dispose();
      map.dispose();
      paper.dispose();
    },
  };
}
