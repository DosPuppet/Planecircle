/**
 * The tavern's folk (PLAN-AB): adventurers, regulars, the innkeeper, the bard, all of them one mesh. Each is built of a few
 * painted shapes from how they look and what their hands do; an arm bends at its elbow to reach its place. They live in
 * the vertex shader: every vertex knows the joint it hangs from and what that joint does (drink, talk, strum, wipe), and
 * whom it belongs to (who sways, who sings); when the game calls for it they all cheer (`uCheer`).
 */
import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  ConeGeometry,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { Joinery, merged, type Triple, tube } from "../common/kit";
import { hash } from "../common/noise";
import { ball, cloth, lit, PAINTS, paint, post, tankard, tinted, turned, works } from "./kit";
import { GROWN } from "./plan";
import type { Room } from "./room";

/** What a joint does. The numbers are the shader's. */
const DOES = { rest: 0, drink: 1, talk: 2, strum: 3, wipe: 4, look: 5, toast: 6, conjure: 7 } as const;
export type Does = keyof typeof DOES;
/** What a body does. */
const BODY = { still: 0, sing: 1, lean: 2 } as const;

export interface Arm {
  /** Where the hand is: to their left (+) or right (-), up from the floor, ahead (plan units, for a man of 1.15). */
  to: Triple;
  does?: Does;
  holds?: "mug" | "pewter" | "cards" | "pipe" | "staff" | "rag" | "spark" | "tray" | "lute";
}

export interface Person {
  x: number;
  z: number;
  /** Which way they face (from +z towards +x). */
  turn: number;
  /** The floor under them. */
  y: number;
  /** Against a man's: their height, their girth. */
  size?: number;
  girth?: number;
  sit?: boolean;
  skin?: string;
  dress: string;
  trim?: string;
  legs?: string;
  /** Its color; "none": bald. */
  hair?: string;
  hat?: "hood" | "mage" | "helm" | "horned" | "cap" | "kerchief" | "bun" | "plume" | "none";
  hatDye?: string;
  beard?: string;
  cape?: string;
  /** Armor on the shoulders and the chest; an apron; long robes; pointed ears; a bull's or an orc's head. */
  armor?: boolean;
  apron?: boolean;
  robe?: boolean;
  ears?: boolean;
  head?: "bull" | "orc";
  left: Arm;
  right: Arm;
  body?: keyof typeof BODY;
}

const SKIN = "#c98e66";
/** An arm: upper, fore. */
const REACH = [0.2, 0.2] as const;

/** The elbow of an arm from a shoulder to a hand: bent down and outwards. */
export function elbow(from: Vector3, to: Vector3, side: number): Vector3 {
  const [a, b] = REACH;
  const way = to.clone().sub(from);
  const d = Math.min(way.length(), (a + b) * 0.985);
  way.normalize();
  to.copy(from).addScaledVector(way, d);
  const along = (a * a - b * b + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, a * a - along * along));
  const pole = new Vector3(side * 0.75, -1, -0.35);
  pole.addScaledVector(way, -pole.dot(way)).normalize();
  return from.clone().addScaledVector(way, along).addScaledVector(pole, off);
}

/** Everyone in the hall, gathered into one geometry. */
export class Crowd {
  private parts: BufferGeometry[] = [];
  private count = 0;

  /** One more. */
  add(p: Person): void {
    const n = this.count++;
    const size = (p.size ?? 1) * GROWN;
    const wide = p.girth ?? 1;
    const place = new Matrix4()
      .makeRotationY(p.turn)
      .scale(new Vector3(size, size, size))
      .setPosition(p.x, p.y, p.z);
    const self = hash(n, 3, 17) * 0.98;
    const member: [number, number, number, number] = [p.x, p.z, p.turn, BODY[p.body ?? "still"] + self];
    /** A part that hangs from a joint. */
    const hang = (w: Joinery, pivot: Triple, does: Does, phase = self) => {
      const g = w.build().applyMatrix4(place);
      const at = new Vector3(...pivot).applyMatrix4(place);
      const k = g.getAttribute("position").count;
      const limb = new Float32Array(k * 4);
      const folk = new Float32Array(k * 4);
      for (let i = 0; i < k; i++) {
        limb.set([at.x, at.y, at.z, DOES[does] + phase], i * 4);
        folk.set(member, i * 4);
      }
      g.setAttribute("aLimb", new BufferAttribute(limb, 4));
      g.setAttribute("aFolk", new BufferAttribute(folk, 4));
      this.parts.push(g);
    };

    const skin = paint(p.skin ?? SKIN, 0.62);
    const dress = cloth(p.dress);
    const trim = cloth(p.trim ?? "#3a2616");
    const leather = paint("#2c1a0e", 0.6);
    const drop = p.sit ? -0.18 : 0;
    const body = new Joinery();
    // Legs: standing or bent over a seat; a robe hides them.
    const breeches = cloth(p.legs ?? "#2e241c");
    for (const s of [-1, 1]) {
      if (p.robe && !p.sit) continue;
      if (p.sit) {
        const [hip, knee, foot] = [
          new Vector3(s * 0.07 * wide, 0.43, 0),
          new Vector3(s * 0.1 * wide, 0.43, 0.25),
          new Vector3(s * 0.1 * wide, 0.06, 0.27),
        ];
        body.add(p.robe ? dress : breeches, tube([hip, knee, foot], p.robe ? 0.075 : 0.056, 6));
        body.add(leather, new BoxGeometry(0.075, 0.06, 0.16), [s * 0.1 * wide, 0.03, 0.3]);
      } else {
        post(body, breeches, 0.055 * wide, 0.045 * wide, 0.5, [s * 0.07 * wide, 0.3, 0], undefined, 7);
        body.add(leather, new BoxGeometry(0.078, 0.12, 0.15), [s * 0.072 * wide, 0.06, 0.02]);
      }
    }
    // The trunk.
    const skirt: [number, number][] =
      p.robe && !p.sit
        ? [
            [0.2, 0.0],
            [0.19, 0.12],
            [0.15, 0.4],
          ]
        : [
            [0.158, 0.36],
            [0.15, 0.48],
          ];
    const trunk: [number, number][] = [...skirt, [0.118, 0.62], [0.142, 0.76], [0.148, 0.85], [0.105, 0.925], [0.045, 0.965]];
    turned(
      body,
      dress,
      trunk.map(([r, y]) => [r * wide, y + drop]),
      [0, 0, 0],
      10,
      undefined,
      [1, 1, 0.78],
    );
    turned(
      body,
      leather,
      [
        [0.121 * wide, 0.585 + drop],
        [0.134 * wide, 0.595 + drop],
        [0.134 * wide, 0.63 + drop],
        [0.121 * wide, 0.64 + drop],
      ],
      [0, 0, 0],
      10,
      undefined,
      [1, 1, 0.8],
    );
    body.box(PAINTS.brass, [0.045, 0.05, 0.02], [0, 0.612 + drop, 0.107 * wide]);
    if (p.apron) {
      // Over breeches it falls straight; over a robe it follows the skirt out.
      const [out, lean] = p.robe ? [0.139, -0.115] : [0.122, 0.05];
      body.box(cloth("#cdbb97"), [0.17 * wide, 0.4, 0.015], [0, 0.45 + drop, out * wide], [lean, 0, 0]);
      body.box(cloth("#cdbb97"), [0.12 * wide, 0.2, 0.015], [0, 0.74 + drop, 0.112 * wide], [-0.08, 0, 0]);
    }
    if (p.armor) {
      ball(body, PAINTS.pewter, 0.152 * wide, [0, 0.79 + drop, 0.004], [1, 0.9, 0.82], undefined, 12);
      for (const s of [-1, 1])
        ball(body, PAINTS.pewter, 0.078, [s * 0.165 * wide, 0.89 + drop, 0], [1.05, 0.8, 1.1], undefined, 9);
    } else {
      // The collar, in their second color.
      turned(
        body,
        trim,
        [
          [0.112 * wide, 0.905 + drop],
          [0.118 * wide, 0.925 + drop],
          [0.052, 0.975 + drop],
        ],
        [0, 0, 0],
        9,
        undefined,
        [1, 1, 0.82],
      );
    }
    if (p.cape) {
      const cape = new Joinery();
      const back: Vector3[] = [];
      for (let i = 0; i <= 5; i++)
        back.push(new Vector3(0, 0.95 - i * (p.sit ? 0.13 : 0.165) + drop, -0.07 - 0.085 * Math.sin((i / 5) * 1.7) * wide));
      cape.add(
        cloth(p.cape),
        tube(back, (u) => 0.1 + 0.09 * u, 9),
        undefined,
      );
      const g = cape.build();
      const at = g.getAttribute("position");
      // Flattened against the back.
      for (let i = 0; i < at.count; i++) at.setZ(i, at.getZ(i) * 0.5 - 0.055 * wide);
      body.add(cloth(p.cape), strip(g));
    }
    hang(body, [0, 0, 0], "rest");

    // The head.
    const head = new Joinery();
    const y = 1.045 + drop;
    if (p.head === "bull") bullHead(head, y, p.hair ?? "#4a2e1c");
    else {
      const face = p.head === "orc" ? paint(p.skin ?? "#5d7a3e", 0.6) : skin;
      ball(head, face, 0.1, [0, y, 0], [0.92, 1.08, 0.98], undefined, 11);
      ball(head, face, 0.021, [0, y - 0.008, 0.1], [0.9, 1.2, 1]);
      for (const s of [-1, 1]) {
        ball(head, PAINTS.black, 0.0135, [s * 0.037, y + 0.018, 0.088], undefined, undefined, 5);
        if (p.ears || p.head === "orc")
          head.add(face, new ConeGeometry(0.022, 0.1, 5), [s * 0.115, y + 0.03, -0.01], [0, 0, -s * 1.1]);
        if (p.head === "orc") head.add(PAINTS.bone, new ConeGeometry(0.011, 0.045, 5), [s * 0.036, y - 0.035, 0.096]);
      }
      headgear(head, p, y);
      if (p.beard) {
        const b = cloth(p.beard);
        ball(head, b, 0.07, [0, y - 0.075, 0.052], [1, 1.35, 0.66], undefined, 8);
        ball(head, b, 0.042, [0, y - 0.03, 0.08], [1.25, 0.5, 0.6], undefined, 7);
      }
    }
    hang(head, [0, 0.95 + drop, 0], "look", hash(n, 9, 17) * 0.98);

    // The arms.
    const sleeve = p.armor ? PAINTS.pewter : dress;
    for (const [s, arm] of [
      [1, p.left],
      [-1, p.right],
    ] as const) {
      const w = new Joinery();
      const shoulder = new Vector3(s * 0.15 * wide, 0.87 + drop, 0);
      const hand = new Vector3(...arm.to);
      const bend = elbow(shoulder, hand, s);
      w.add(
        sleeve,
        tube([shoulder, bend], (u) => 0.046 - 0.006 * u, 7),
      );
      ball(w, sleeve, 0.041, [bend.x, bend.y, bend.z], undefined, undefined, 6);
      w.add(
        p.armor ? leather : dress,
        tube([bend, hand], (u) => 0.039 - 0.008 * u, 7),
      );
      ball(w, skin, 0.036, [hand.x, hand.y, hand.z], undefined, undefined, 7);
      hold(w, arm, hand);
      hang(w, [shoulder.x, shoulder.y, shoulder.z], arm.does ?? "rest", hash(n, s + 5, 17) * 0.98);
    }
  }

  get people(): number {
    return this.count;
  }

  build(): BufferGeometry {
    const g = merged(this.parts);
    this.parts = [];
    return g;
  }
}

/** A geometry built by a joinery, bare again (painted afresh when it is added to another). */
function strip(g: BufferGeometry): BufferGeometry {
  g.computeVertexNormals();
  g.deleteAttribute("color");
  g.deleteAttribute("aFinish");
  return g;
}

function headgear(w: Joinery, p: Person, y: number): void {
  const dye = cloth(p.hatDye ?? p.trim ?? "#3a2616");
  const hair = cloth(p.hair && p.hair !== "none" ? p.hair : "#3b2413");
  const hat = p.hat ?? "none";
  if (hat !== "hood" && hat !== "helm" && hat !== "horned" && p.hair !== "none")
    ball(w, hair, 0.108, [0, y + 0.022, -0.024], [0.99, 1.0, 0.98], undefined, 10);
  switch (hat) {
    case "hood":
      ball(w, dye, 0.124, [0, y + 0.008, -0.04], [1, 1.12, 1.0], undefined, 11);
      w.add(dye, new ConeGeometry(0.06, 0.16, 7), [0, y + 0.02, -0.17], [-1.9, 0, 0]);
      break;
    case "mage": {
      turned(
        w,
        dye,
        [
          [0.0, 0.0],
          [0.225, -0.012],
          [0.23, 0.004],
          [0.118, 0.035],
        ],
        [0, y + 0.055, -0.01],
        14,
      );
      const cone: Vector3[] = [];
      for (let i = 0; i <= 7; i++) {
        const u = i / 7;
        cone.push(new Vector3(0.05 * u * u, y + 0.075 + 0.36 * u - 0.06 * u * u, -0.012 - 0.14 * u * u));
      }
      w.add(
        dye,
        tube(cone, (u) => 0.118 * (1 - u) ** 0.85 + 0.004, 10),
      );
      turned(
        w,
        PAINTS.gold,
        [
          [0.119, 0.03],
          [0.124, 0.036],
          [0.118, 0.066],
          [0.112, 0.06],
        ],
        [0, y + 0.055, -0.012],
        12,
      );
      break;
    }
    case "helm":
    case "horned":
      ball(w, PAINTS.pewter, 0.118, [0, y + 0.03, -0.012], [1, 1, 1], undefined, 12);
      w.box(PAINTS.pewter, [0.022, 0.11, 0.02], [0, y + 0.005, 0.108]);
      if (hat === "horned")
        for (const s of [-1, 1]) {
          const horn: Vector3[] = [];
          for (let i = 0; i <= 6; i++) {
            const u = i / 6;
            horn.push(new Vector3(s * (0.1 + 0.13 * Math.sin(u * 1.6)), y + 0.06 + 0.16 * u * u + 0.02 * u, -0.01));
          }
          w.add(
            PAINTS.bone,
            tube(horn, (u) => 0.028 * (1 - u * 0.85), 6),
          );
        }
      break;
    case "plume": {
      turned(
        w,
        dye,
        [
          [0.0, 0.05],
          [0.19, 0.0],
          [0.2, 0.012],
          [0.112, 0.035],
          [0.1, 0.1],
          [0, 0.115],
        ],
        [0, y + 0.05, -0.01],
        13,
        [0.12, 0, -0.14],
      );
      const feather: Vector3[] = [];
      for (let i = 0; i <= 6; i++) {
        const u = i / 6;
        feather.push(new Vector3(0.1 + 0.02 * u, y + 0.11 + 0.12 * Math.sin(u * 2.2), 0.05 - 0.3 * u));
      }
      w.add(
        cloth("#d9482f"),
        tube(feather, (u) => 0.022 * Math.sin(0.4 + u * 2.5), 6),
      );
      break;
    }
    case "cap":
      ball(w, dye, 0.115, [0, y + 0.045, -0.02], [1.02, 0.78, 1.05], undefined, 10);
      break;
    case "kerchief":
      ball(w, dye, 0.114, [0, y + 0.026, -0.022], [1, 0.98, 1], undefined, 10);
      w.add(dye, new ConeGeometry(0.05, 0.12, 6), [0, y - 0.02, -0.14], [-2.5, 0, 0]);
      break;
    case "bun":
      ball(w, hair, 0.055, [0, y + 0.105, -0.075], undefined, undefined, 7);
      break;
  }
}

/** A minotaur's head: a muzzle, a ring in it, wide horns. */
function bullHead(w: Joinery, y: number, hair: string): void {
  const fur = cloth(hair);
  ball(w, fur, 0.115, [0, y + 0.01, -0.01], [1, 1, 1.05], undefined, 11);
  ball(w, fur, 0.072, [0, y - 0.035, 0.1], [1, 0.85, 1.25], undefined, 9);
  ball(w, paint("#2a1712", 0.5), 0.05, [0, y - 0.045, 0.165], [1.15, 0.75, 0.6], undefined, 8);
  for (const s of [-1, 1]) {
    ball(w, PAINTS.black, 0.015, [s * 0.06, y + 0.03, 0.09], undefined, undefined, 5);
    w.add(fur, new ConeGeometry(0.03, 0.1, 6), [s * 0.145, y + 0.015, -0.02], [0, 0, -s * 1.75]);
    const horn: Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      horn.push(new Vector3(s * (0.08 + 0.2 * Math.sin(u * 1.75)), y + 0.075 + 0.19 * u * u, 0.02 * u));
    }
    w.add(
      tinted(PAINTS.bone, "#b89f70"),
      tube(horn, (u) => 0.033 * (1 - u * 0.86), 7),
    );
  }
}

/** What a hand holds. */
function hold(w: Joinery, arm: Arm, h: Vector3): void {
  switch (arm.holds) {
    case "mug":
      tankard(w, [h.x, h.y - 0.05, h.z + 0.045], 0.15, 2.2);
      break;
    case "pewter":
      tankard(w, [h.x, h.y - 0.05, h.z + 0.045], 0.15, 2.2, true);
      break;
    case "cards":
      for (let i = 0; i < 4; i++)
        w.box(
          paint(i % 2 ? "#e0d2ae" : "#d8c79d", 0.7),
          [0.062, 0.09, 0.004],
          [h.x - 0.045 + i * 0.03, h.y + 0.055 - 0.006 * Math.abs(i - 1.5), h.z + 0.02 + i * 0.004],
          [-0.35, 0, 0.28 - i * 0.19],
        );
      break;
    case "pipe":
      w.add(
        PAINTS.darkOak,
        tube(
          [new Vector3(h.x, h.y + 0.02, h.z), new Vector3(h.x, h.y + 0.05, h.z - 0.06), new Vector3(h.x, h.y + 0.11, h.z - 0.11)],
          0.008,
          5,
        ),
      );
      ball(w, PAINTS.darkOak, 0.022, [h.x, h.y + 0.03, h.z + 0.012]);
      ball(w, lit("#ff6a20", 5), 0.014, [h.x, h.y + 0.046, h.z + 0.012], [1, 0.5, 1], undefined, 5);
      break;
    case "staff":
      post(w, PAINTS.darkOak, 0.016, 0.02, 1.5, [h.x, 0.75, h.z], undefined, 7);
      ball(w, lit("#58b8ff", 4), 0.05, [h.x, 1.55, h.z], undefined, undefined, 8);
      break;
    case "rag":
      ball(w, cloth("#b9a57e"), 0.05, [h.x, h.y - 0.02, h.z + 0.03], [1.3, 0.4, 1]);
      break;
    case "spark":
      ball(w, lit("#7ad0ff", 7), 0.03, [h.x, h.y + 0.11, h.z + 0.02], undefined, undefined, 7);
      break;
    case "lute": {
      // Its belly against theirs, its neck in the left hand.
      const belly = paint("#a8602a", 0.35, 0, 0, 1);
      ball(w, belly, 0.13, [-0.05, h.y - 0.1, h.z - 0.02], [1.25, 1, 0.45], [0, 0, 0.42], 12);
      ball(w, PAINTS.black, 0.034, [-0.02, h.y - 0.09, h.z + 0.038], [1, 1, 0.2], undefined, 8);
      w.box(PAINTS.darkOak, [0.36, 0.036, 0.022], [0.19, h.y + 0.012, h.z + 0.008], [0, 0, 0.42]);
      w.box(PAINTS.darkOak, [0.1, 0.05, 0.02], [0.375, h.y + 0.085, h.z - 0.012], [0, 0.5, 0.42]);
      break;
    }
    case "tray":
      turned(
        w,
        PAINTS.oak,
        [
          [0, 0],
          [0.19, 0],
          [0.2, 0.025],
          [0.18, 0.012],
          [0, 0.012],
        ],
        [h.x, h.y + 0.035, h.z],
        14,
      );
      for (const [dx, dz] of [
        [-0.08, 0.02],
        [0.07, -0.06],
        [0.04, 0.09],
      ] as const)
        tankard(w, [h.x + dx, h.y + 0.05, h.z + dz], 0.13, dx * 20);
      break;
  }
}

const LIFE = /* glsl */ `
attribute vec4 aLimb;
attribute vec4 aFolk;
uniform float uTime;
uniform float uCheer;
/** Turns a place about a line through a pivot. */
vec3 about(vec3 p, vec3 pivot, vec3 axis, float a) {
  vec3 d = p - pivot;
  float c = cos(a);
  return pivot + d * c + cross(axis, d) * sin(a) + axis * dot(axis, d) * (1.0 - c);
}
/** Where a vertex is now; \`w\` 0: a direction (a normal), which only turns. */
vec3 alive(vec3 p, float w) {
  vec3 right = vec3(cos(aFolk.z), 0.0, -sin(aFolk.z));
  vec3 ahead = vec3(sin(aFolk.z), 0.0, cos(aFolk.z));
  float self = fract(aFolk.w) * 40.0;
  float body = floor(aFolk.w);
  float does = floor(aLimb.w);
  float own = fract(aLimb.w);
  vec3 pivot = aLimb.xyz * w;
  vec3 foot = vec3(aFolk.x, 0.0, aFolk.y) * w;
  // What a cheer does to each: some at once, some a little later, a few hardly look up.
  float cheer = clamp(uCheer * 1.6 - fract(own * 7.0 + self) * 0.6, 0.0, 1.0);
  if (does > 0.5 && does < 1.5) {
    // Drinks: the mug to the lips, now and then.
    float k = fract(uTime * (0.055 + 0.03 * own) + own);
    float up = smoothstep(0.0, 0.05, k) * smoothstep(0.24, 0.18, k);
    p = about(p, pivot, right, -1.15 * up * (1.0 - cheer) - 1.5 * cheer);
  } else if (does > 1.5 && does < 2.5) {
    // Talks with the hands.
    float t = uTime * (1.5 + own) + own * 30.0;
    float talk = smoothstep(-0.2, 0.6, sin(uTime * 0.31 + own * 20.0));
    p = about(p, pivot, right, -(0.35 + 0.3 * sin(t) + 0.15 * sin(t * 2.3)) * talk - 1.7 * cheer);
    p = about(p, pivot, ahead, 0.2 * sin(t * 0.7) * talk);
  } else if (does > 2.5 && does < 3.5) {
    p = about(p, pivot, right, 0.16 * sin(uTime * 13.0) * (0.6 + 0.4 * sin(uTime * 1.9)));
  } else if (does > 3.5 && does < 4.5) {
    p = about(p, pivot, right, 0.12 * sin(uTime * 3.4));
    p = about(p, pivot, vec3(0.0, 1.0, 0.0), 0.3 * cos(uTime * 3.4));
  } else if (does > 4.5 && does < 5.5) {
    // Looks around, nods.
    float turn = smoothstep(-0.3, 0.3, sin(uTime * 0.43 + own * 30.0)) - 0.5;
    p = about(p, pivot, vec3(0.0, 1.0, 0.0), 0.75 * turn * (1.0 - cheer));
    p = about(p, pivot, right, 0.09 * sin(uTime * 1.7 + own * 50.0) - 0.25 * cheer);
  } else if (does > 5.5 && does < 6.5) {
    // Raises a mug with the song.
    p = about(p, pivot, right, -0.75 - 0.45 * sin(uTime * 2.6 + self * 0.05) - 0.5 * cheer);
  } else if (does > 6.5) {
    p = about(p, pivot, right, -0.3 - 0.12 * sin(uTime * 1.3));
    p = about(p, pivot, ahead, 0.14 * sin(uTime * 1.7));
  }
  if (does < 0.5) cheer = clamp(uCheer * 1.6 - fract(self) * 0.6, 0.0, 1.0);
  // The body: breath; a song swayed to, side by side; leaning on the table.
  float sway = 0.018 * sin(uTime * 1.1 + self);
  float bow = 0.012 * sin(uTime * 0.8 + self * 1.7);
  if (body > 0.5 && body < 1.5) sway = 0.13 * sin(uTime * 1.3);
  if (body > 1.5 && body < 2.5) bow += 0.16 * (1.0 - cheer);
  p = about(p, foot, ahead, sway);
  p = about(p, foot, right, bow);
  p.y += w * 0.09 * abs(sin(uTime * 7.0 + self)) * cheer;
  return p;
}
`;

/** The folk's material: the painted works', brought to life. */
export function folkMaterial(room: Room, cheer: { value: number }): MeshStandardMaterial {
  const m = works(room);
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.uCheer = cheer;
    shader.vertexShader = `${LIFE}\n${shader.vertexShader
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nobjectNormal = alive(objectNormal, 0.0);")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed = alive(transformed, 1.0);")}`;
  };
  m.customProgramCacheKey = () => `${key}|alive`;
  return m;
}

export function folkMesh(geometry: BufferGeometry, material: MeshStandardMaterial): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
