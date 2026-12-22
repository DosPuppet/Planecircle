/**
 * What drifts and flies in the tavern (PLAN-AB): dust that glitters where it crosses the moonlight, the smoke of a pipe
 * and of a dragon's nose, a pixie on her rounds, the young mage's spell over the round table. All of it is drawn as small
 * cards turned to the viewer, moved by their shaders; the pixie and the spell are lamps of the field as well.
 */
import {
  AddEquation,
  AdditiveBlending,
  type BufferGeometry,
  CatmullRomCurve3,
  Color,
  CustomBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { hash } from "../common/noise";
import { OUT } from "./fire";
import type { TavernPlan } from "./plan";
import { ROOM_GLSL, type Room } from "./room";

export interface Wonder {
  mesh: Mesh;
  update?(time: number): void;
  dispose(): void;
}

/** Cards facing the viewer, `count` of them, each with four numbers drawn by lot (`aSeed`). */
function cards(count: number, salt: number): { geometry: BufferGeometry; dispose(): void } {
  const g = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute("position", quad.getAttribute("position"));
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = hash(i, salt);
  g.setAttribute("aSeed", new InstancedBufferAttribute(seeds, 4));
  g.instanceCount = count;
  return {
    geometry: g as BufferGeometry,
    dispose() {
      g.dispose();
      quad.dispose();
    },
  };
}

/** Points of light; `body` sets their place `p`, their `size` and their `tint` (GLSL). */
function specks(room: Room, count: number, salt: number, head: string, body: string, uniforms: Record<string, IUniform>): Wonder {
  const { geometry, dispose } = cards(count, salt);
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
attribute vec4 aSeed;
varying vec3 vTint;
varying vec2 vAt;
${ROOM_GLSL}
${head}
void main() {
  vAt = position.xy * 2.0;
  vec3 p = vec3(0.0);
  vec3 tint = vec3(0.0);
  float size = 0.02;
  ${body}
  vTint = tint;
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  // (One that shines on nothing is not drawn.)
  size *= step(0.004, max(tint.r, max(tint.g, tint.b)));
  gl_Position = projectionMatrix * (view + vec4(position.xy * size * length(modelMatrix[0].xyz), 0.0, 0.0));
}`,
    fragmentShader: /* glsl */ `
varying vec3 vTint;
varying vec2 vAt;
void main() {
  gl_FragColor = vec4(vTint * smoothstep(1.0, 0.0, length(vAt)), 1.0);
  ${OUT}
}`,
    uniforms: { ...room.uniforms, ...uniforms },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return {
    mesh,
    dispose() {
      dispose();
      material.dispose();
    },
  };
}

/** Dust: unseen in the dark, it glitters in the moon's shafts and, a little, before the fire. */
export function createDust(room: Room, plan: TavernPlan, moon: { value: Vector3 }, count: number): Wonder {
  const { table: t } = plan;
  return specks(
    room,
    count,
    301,
    "uniform vec3 uMoonLight;\nuniform vec4 uOver;",
    /* glsl */ `
  p = vec3(mix(uOver.x, uOver.z, aSeed.x), 0.25 + 2.9 * aSeed.y, mix(uOver.y, uOver.w, aSeed.z));
  float own = aSeed.w * 6.2832;
  p += vec3(sin(uTime * 0.11 + own), 0.6 * sin(uTime * 0.083 + own * 1.7), cos(uTime * 0.097 + own * 2.3)) * 0.8;
  p.y -= 0.35 * fract(uTime * 0.01 + aSeed.w);
  // It turns as it drifts: it catches the light, then not.
  float glint = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (0.7 + 0.9 * aSeed.w) + own * 9.0), 3.0);
  vec4 fire = fireFrom(p);
  tint = (uMoonLight * moonPass(p, 1.0) * 0.55 + uFireColor * fire.w * fire.w * 0.4) * glint;
  size = 0.022 + 0.02 * aSeed.w;`,
    { uMoonLight: moon, uOver: { value: { x: t.x0 - 1.5, y: t.z0 - 0.6, z: t.x1 + 3, w: t.z1 - 1 } } },
  );
}

/** Where something smokes. */
export interface Vent {
  at: Vector3;
  /** Its puffs' size, once grown. */
  size: number;
  /** Which way the first of it goes (a breath; none: up). */
  way?: Vector3;
  /** The sleeper's breath: only while it breathes out, warm at first. */
  breath?: boolean;
}

const PUFFS = 9;

/** Smoke in puffs: they rise, grow, wear away. */
export function createVapors(room: Room, vents: Vent[]): Wonder {
  const { geometry, dispose } = cards(vents.length * PUFFS, 302);
  const from = new Float32Array(vents.length * PUFFS * 4);
  const way = new Float32Array(vents.length * PUFFS * 4);
  vents.forEach((v, n) => {
    for (let i = 0; i < PUFFS; i++) {
      from.set([v.at.x, v.at.y, v.at.z, v.size], (n * PUFFS + i) * 4);
      way.set([v.way?.x ?? 0, v.way?.y ?? 0, v.way?.z ?? 0, (v.breath ? 10 : 0) + i / PUFFS], (n * PUFFS + i) * 4);
    }
  });
  geometry.setAttribute("aFrom", new InstancedBufferAttribute(from, 4));
  geometry.setAttribute("aWay", new InstancedBufferAttribute(way, 4));
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
attribute vec4 aSeed;
attribute vec4 aFrom;
attribute vec4 aWay;
varying vec2 vAt;
varying vec4 vPuff;
varying vec3 vLit;
${ROOM_GLSL}
void main() {
  vAt = position.xy * 2.0;
  bool breath = aWay.w > 5.0;
  float turn = breath ? aWay.w - 10.0 : aWay.w;
  float life = breath ? 3.4 : 4.6;
  float k = uTime / life + turn;
  float age = fract(k);
  float born = uTime - age * life;
  float own = fract(aSeed.x + floor(k) * 0.618);
  float strong = 1.0;
  if (breath) {
    // (The same breath as its flanks': \`sigh\` in dragon.ts.)
    float b = fract(born * 0.19);
    strong = b < 0.55 ? 0.0 : sin((b - 0.55) / 0.45 * 3.1416);
    strong *= strong;
  }
  float rise = age * (breath ? 0.75 : 1.15);
  vec3 p = aFrom.xyz + aWay.xyz * (1.0 - exp(-age * 3.5)) + vec3(0.0, rise * (0.6 + 0.5 * age), 0.0);
  p.xz += (vec2(sin(uTime * 0.7 + own * 20.0 + age * 4.0), cos(uTime * 0.6 + own * 30.0 + age * 3.0)) * 0.22 + vec2(0.18, -0.12)) * age;
  float size = aFrom.w * (0.16 + 0.95 * sqrt(age));
  float thick = strong * smoothstep(0.0, 0.08, age) * pow(1.0 - age, 1.4);
  vPuff = vec4(own, age, thick, own * 6.2832 + age * 1.3);
  vec4 fire = fireFrom(p);
  vLit = vec3(0.055, 0.043, 0.036) + uFireColor * fire.w * 0.035;
  if (breath) vLit += vec3(1.0, 0.28, 0.05) * 1.6 * exp(-age * 16.0);
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * (view + vec4(position.xy * size * step(0.002, thick) * length(modelMatrix[0].xyz), 0.0, 0.0));
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uNoise;
varying vec2 vAt;
varying vec4 vPuff;
varying vec3 vLit;
void main() {
  float r = length(vAt);
  if (r > 1.0) discard;
  float c = cos(vPuff.w);
  float s = sin(vPuff.w);
  vec2 q = mat2(c, s, -s, c) * vAt;
  float n = texture2D(uNoise, q * 0.09 + vPuff.x * 7.0 + vPuff.y * 0.05).r;
  float wisp = texture2D(uNoise, q * 0.21 + vPuff.x * 3.0 - vPuff.y * 0.08).g;
  float a = smoothstep(1.0, 0.1, r) * smoothstep(0.3 + 0.3 * vPuff.y, 0.75, n * 0.65 + wisp * 0.35 + 0.18) * vPuff.z * 0.85;
  gl_FragColor = vec4(vLit * a, a * 0.55);
  ${OUT}
}`,
    uniforms: room.uniforms,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return {
    mesh,
    dispose() {
      dispose();
      material.dispose();
    },
  };
}

/**
 * The pixie's rounds: from the dragon to the hearth, along the table's far edge over the watchers, to the bar, the round
 * table, the bard, and back; never over the battlefields.
 */
export function pixieWay(plan: TavernPlan): CatmullRomCurve3 {
  const { table: t, rim, round, bard, dragon, armchair } = plan;
  const mid = (t.x0 + t.x1) / 2;
  const far = t.z0;
  return new CatmullRomCurve3(
    [
      new Vector3(dragon.x + 0.3, 0.75, dragon.z - 0.4),
      new Vector3(dragon.x + 0.75, 1.25, rim.z0 + 3.2),
      new Vector3(t.x0 - 0.1, 1.5, far + 0.7),
      new Vector3(mid - 5.6, 0.95, far + 0.15),
      new Vector3(mid - 3.4, 0.6, far + 0.3),
      new Vector3(mid - 0.8, 0.95, far + 0.05),
      new Vector3(mid + 2.6, 0.7, far + 0.25),
      new Vector3(mid + 5.4, 1.05, far + 0.1),
      new Vector3(t.x1 + 0.5, 1.45, rim.z0 + 0.7),
      new Vector3(t.x1 + 1.5, 0.9, rim.z0 + 3.2),
      new Vector3(round.x + 0.5, 0.95, round.z - 0.7),
      new Vector3(round.x + 0.2, 0.8, round.z + 1.1),
      new Vector3(bard.x + 0.1, 0.95, bard.z - 0.3),
      new Vector3(t.x1 + 0.55, 1.0, rim.z0 + 6.4),
      new Vector3(t.x1 + 0.15, 1.5, far + 0.9),
      new Vector3(mid + 3.9, 1.1, far - 0.15),
      new Vector3(mid + 0.4, 0.75, far + 0.2),
      new Vector3(mid - 4.4, 1.15, far - 0.1),
      new Vector3(t.x0 - 0.35, 1.35, rim.z0 + 1.2),
      new Vector3(armchair.x + 0.7, 0.95, armchair.z - 0.6),
      new Vector3(armchair.x - 0.2, 0.75, armchair.z + 0.35),
    ],
    true,
    "centripetal",
  );
}

/** Her pace, in units a second. */
const PACE = 1.05;
const TRAIL = 54;

export function createPixie(room: Room, plan: TavernPlan): Wonder {
  const way = pixieWay(plan);
  way.arcLengthDivisions = 600;
  const long = way.getLength();
  const place = (time: number, to: Vector3): Vector3 => {
    // She hurries, she dawdles; she bobs.
    const k = (time * PACE + 0.9 * Math.sin(time * 0.63) + 0.45 * Math.sin(time * 1.31 + 2)) / long;
    way.getPointAt(((k % 1) + 1) % 1, to);
    to.x += 0.1 * Math.sin(time * 2.3);
    to.y += 0.09 * Math.sin(time * 3.1 + 1) + 0.04 * Math.sin(time * 7.3);
    to.z += 0.1 * Math.cos(time * 1.9);
    return to;
  };
  const { geometry, dispose } = cards(TRAIL + 1, 303);
  const at = new InstancedBufferAttribute(new Float32Array((TRAIL + 1) * 4), 4);
  geometry.setAttribute("aAt", at);
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
attribute vec4 aSeed;
attribute vec4 aAt;
uniform float uTime;
varying vec2 vAt;
varying vec3 vSelf;
void main() {
  vAt = position.xy * 2.0;
  float age = aAt.w;
  bool her = age < 0.0;
  vSelf = vec3(her ? -1.0 : age, aSeed.x, uTime);
  vec3 p = aAt.xyz;
  float size = 0.62;
  if (!her) {
    // Her dust falls behind her.
    p += (aSeed.xyz - 0.5) * (0.06 + 0.2 * age) - vec3(0.0, 0.34 * age * age, 0.0);
    size = (0.03 + 0.045 * aSeed.w) * (1.0 - age);
  }
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * (view + vec4(position.xy * size * length(modelMatrix[0].xyz), 0.0, 0.0));
}`,
    fragmentShader: /* glsl */ `
varying vec2 vAt;
varying vec3 vSelf;
/** A wing: a petal from the middle outwards. */
float petal(vec2 p, float a, float len, float wide) {
  float c = cos(a);
  float s = sin(a);
  vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  float u = clamp(q.x / len, 0.0, 1.0);
  float w = wide * sqrt(u) * (1.0 - u * u * u);
  return smoothstep(1.0, 0.55, abs(q.y) / max(w, 1e-3)) * step(0.0, q.x) * step(q.x, len);
}
void main() {
  vec3 col;
  if (vSelf.x < 0.0) {
    float r = length(vAt);
    vec2 p = vec2(abs(vAt.x), vAt.y);
    float beat = 0.5 + 0.5 * sin(vSelf.z * 31.0);
    float wings = petal(p, 0.75 - 0.35 * beat, 0.62, 0.17) + 0.7 * petal(p, -0.45 - 0.25 * beat, 0.42, 0.12);
    float body = smoothstep(1.0, 0.2, length((vAt - vec2(0.0, -0.03)) * vec2(11.0, 5.0))) + smoothstep(1.0, 0.3, length((vAt - vec2(0.0, 0.19)) * 12.0));
    col = vec3(0.35, 1.0, 0.78) * (exp(-r * 5.0) * 1.1 + exp(-r * 2.4) * 0.22) * smoothstep(1.0, 0.7, r);
    col += vec3(0.55, 1.0, 0.92) * wings * 0.55 + vec3(1.0, 0.98, 0.85) * body * 3.0;
  } else {
    float twinkle = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(vSelf.z * 9.0 + vSelf.y * 60.0), 2.0);
    col = mix(vec3(0.6, 1.0, 0.8), vec3(1.0, 0.85, 0.4), vSelf.y) * smoothstep(1.0, 0.0, length(vAt)) * (1.0 - vSelf.x) * twinkle * 2.4;
  }
  gl_FragColor = vec4(col, 1.0);
  ${OUT}
}`,
    uniforms: { uTime: room.uniforms.uTime },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  const lamp = room.lamps.add({ at: new Vector3(0, 1, 0), color: "#5effc8", power: 0.62, reach: 2.5, glow: 0.42 });
  const p = new Vector3();
  return {
    mesh,
    update(time) {
      place(time, p);
      at.setXYZW(0, p.x, p.y, p.z, -1);
      if (lamp >= 0) {
        room.lamps.move(lamp, p.x, p.y, p.z);
        room.lamps.shine(lamp, 0.85 + 0.15 * Math.sin(time * 6.1));
      }
      // Each grain was dropped where she was at the time.
      const every = 0.045;
      const first = Math.floor(time / every);
      for (let i = 0; i < TRAIL; i++) {
        const born = (first - i) * every;
        const n = (((first - i) % TRAIL) + TRAIL) % TRAIL;
        place(born, p);
        at.setXYZW(1 + n, p.x, p.y, p.z, Math.min(1, (time - born) / (TRAIL * every)));
      }
      at.needsUpdate = true;
    },
    dispose() {
      dispose();
      material.dispose();
    },
  };
}

export interface Trick extends Wonder {
  /** The magic's color now, how strong it bursts (0: its rest). */
  color: Color;
  burst: number;
}

/** The young mage's spell: a whirl of sparks over the table, in the colors of the last magic cast in the game. */
export function createTrick(room: Room, at: Vector3, count: number): Trick {
  const uAt = { value: at };
  const uMagic = { value: new Color("#6a7dff") };
  const uBurst = { value: 0 };
  const w = specks(
    room,
    count,
    304,
    "uniform vec3 uAt;\nuniform vec3 uMagic;\nuniform float uBurst;",
    /* glsl */ `
  // Two arms around a bright heart, tilted, turning; a burst throws them wide.
  float far = pow(aSeed.x, 0.7);
  float arm = step(0.5, aSeed.y) * 3.1416;
  float a = arm + far * 4.2 - uTime * (2.4 - 1.5 * far) + (aSeed.z - 0.5) * (0.5 + 0.7 * far);
  float r = 0.44 * far * (1.0 + 2.2 * uBurst);
  p = vec3(cos(a) * r, (aSeed.w - 0.5) * 0.1 * (1.0 - far) + 0.05 * sin(uTime * 1.3), sin(a) * r);
  float tilt = 0.5 + 0.12 * sin(uTime * 0.7);
  p.yz = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * p.yz;
  p += uAt + vec3(0.0, 0.9 * uBurst * aSeed.z, 0.0);
  float blink = 0.55 + 0.45 * sin(uTime * (3.0 + 5.0 * aSeed.w) + aSeed.y * 50.0);
  tint = mix(vec3(1.0), uMagic, 0.35 + 0.65 * far) * (1.6 - far) * blink * 1.7 * (1.0 + 1.5 * uBurst);
  size = 0.034 + 0.03 * aSeed.w * (1.2 - far);`,
    { uAt, uMagic, uBurst },
  );
  const lamp = room.lamps.add({ at, color: "#6a7dff", power: 0.9, reach: 2.4, glow: 0.45 });
  const trick: Trick = {
    ...w,
    color: uMagic.value,
    burst: 0,
    update(time) {
      uBurst.value = trick.burst;
      if (lamp >= 0)
        room.lamps.tint(
          lamp,
          uMagic.value,
          (0.75 + 0.2 * Math.sin(time * 2.7) + 0.08 * Math.sin(time * 9.1)) * (1 + 2.4 * trick.burst),
        );
    },
  };
  return trick;
}
