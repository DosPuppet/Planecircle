/**
 * The kagaribi (PLAN-X X6, rekindled in PLAN-Z): a shrine's fire basket on a rock in the water, before the torii; its
 * light rakes across the table as the tavern's fireplace does (the scene's fire light: a point light, its shadows all
 * around, fixed in place so its shadow maps stay; only its strength and color waver), and glows in the mist. An iron
 * tripod, a cage of bars, burning logs among the painted works; a flame drawn by a shader, licking up; embers rising on
 * the wind.
 */
import {
  AdditiveBlending,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  type PointLight,
  Quaternion,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from "three";
import type { Joinery, Paint } from "../common/kit";
import { hash } from "../common/noise";
import { PAINTS, swept } from "./kit";
import type { Night } from "./night";
import type { ShrinePlan } from "./plan";

/** The fire's light: its strength at rest and how it falls off (gentler than physical, so it reaches across the table). */
const LIGHT = 15;
const DECAY = 1.5;
/** The basket's height over the rock, the rock's top over the water. */
const BASKET = 0.74;
const ROCK = 0.13;

/** For a shader that gives light: the tones mapped here only when there is no post-processing. */
export const OUT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>`;

/** A flame's colors, from its edge to its heart. */
export type FlameColors = [string, string, string];
const FIRE: FlameColors = ["#f3550f", "#ffa23f", "#ffe2a4"];

/** The card a flame is drawn on: one unit wide, standing on its bottom edge. */
export function flameCard(): PlaneGeometry {
  const g = new PlaneGeometry(1, 1);
  g.translate(0, 0.5, 0);
  return g;
}

/**
 * A flame on an upright card turned to the viewer (leaning towards them: they look down at it), its tongues torn by the
 * noise rising through it. `uGlow`: its strength now.
 */
function flameMaterial(night: Night, seed: number, colors: FlameColors): ShaderMaterial {
  const [edge, body, heart] = colors.map((c) => new Color(c));
  return new ShaderMaterial({
    vertexShader: /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = vec2(position.x * 2.0, position.y);
  vec4 root = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec3 away = cameraPosition - root.xyz;
  vec3 side = normalize(vec3(away.z, 0.0, -away.x));
  vec3 rise = normalize(vec3(0.0, 1.0, 0.0) - normalize(vec3(away.x, 0.0, away.z)) * 0.35);
  vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
  gl_Position = projectionMatrix * viewMatrix * vec4(root.xyz + side * position.x * size.x + rise * position.y * size.y, 1.0);
}`,
    fragmentShader: /* glsl */ `
varying vec2 vAt;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uSeed;
uniform float uGlow;
uniform vec3 uEdge;
uniform vec3 uBody;
uniform vec3 uHeart;
void main() {
  float y = vAt.y;
  vec2 q = vec2(vAt.x * 0.07 + uSeed, y * 0.11 - uTime * 0.23);
  float a = texture2D(uNoise, q).g;
  float b = texture2D(uNoise, q * 2.6 + vec2(0.31, -uTime * 0.21)).r;
  float n = a * 0.6 + b * 0.4 - 0.5;
  float x = vAt.x + n * 1.5 * y;
  float wide = 0.62 * pow(max(0.0, 1.0 - y), 0.6) * smoothstep(-0.05, 0.22, y);
  float body = 1.0 - abs(x) / max(wide, 1e-3);
  float heat = body * (1.35 - 1.1 * y) + n * 2.0 * (0.25 + y);
  float shape = smoothstep(0.0, 0.42, heat) * smoothstep(1.0, 0.75, y) * step(0.0, body);
  vec3 col = mix(uEdge, uBody, smoothstep(0.05, 0.5, heat));
  col = mix(col, uHeart, smoothstep(0.5, 1.15, heat));
  gl_FragColor = vec4(col * (1.0 + 2.4 * smoothstep(0.2, 1.1, heat)) * uGlow, shape);
  ${OUT}
}`,
    uniforms: {
      uNoise: night.uniforms.uNoise,
      uTime: night.uniforms.uTime,
      uSeed: { value: seed },
      uGlow: { value: 1 },
      uEdge: { value: edge },
      uBody: { value: body },
      uHeart: { value: heart },
    },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
}

/**
 * A spirit's flame, facing the viewer: a ball of light, its tail rising from it, waving, blown behind it as it moves
 * (`uLean`, across the screen). `uGlow`: its strength now.
 */
export function spiritMaterial(night: Night, seed: number, colors: FlameColors): ShaderMaterial {
  const [edge, body, heart] = colors.map((c) => new Color(c));
  return new ShaderMaterial({
    vertexShader: /* glsl */ `
varying vec2 vAt;
void main() {
  vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
  // The heart of the ball at the spirit's place, in units of its height.
  vAt = vec2(position.x * size.x / size.y, position.y - 0.24);
  vec4 root = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  // Where the sky's up points on the screen, there.
  vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  vec2 rise = normalize(up.xy * -root.z + root.xy * up.z);
  root.xy += (rise * vAt.y + vec2(rise.y, -rise.x) * vAt.x) * size.y;
  gl_Position = projectionMatrix * root;
}`,
    fragmentShader: /* glsl */ `
varying vec2 vAt;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uSeed;
uniform float uGlow;
uniform float uLean;
uniform vec3 uEdge;
uniform vec3 uBody;
uniform vec3 uHeart;
void main() {
  const float R = 0.125;
  float s = clamp(vAt.y / 0.68, 0.0, 1.0);
  float n = texture2D(uNoise, vec2(vAt.x * 0.3 + uSeed, vAt.y * 0.35 - uTime * 0.13)).g - 0.5;
  float way = uLean * s * s + (sin(uTime * 2.3 + uSeed * 40.0 - s * 4.2) * 0.075 + n * 0.3) * s;
  float ball = length(vAt) / R;
  float tail = abs(vAt.x - way) / (R * 0.92 * pow(1.0 - s, 0.75) * (1.0 + n * 1.4 * s) + 1e-3);
  float d = vAt.y > 0.0 ? min(tail, ball) : ball;
  float flame = smoothstep(1.0, 0.45, d) * (1.0 - s * s);
  float heart = smoothstep(0.85, 0.1, ball);
  float halo = exp(-ball * 1.25) * 0.55;
  // Gone at the card's edge.
  halo *= smoothstep(0.24, 0.16, length(vAt));
  vec3 col = uEdge * halo + mix(uEdge, uBody, 0.35 + 0.65 * flame) * flame * (1.5 - s * 0.9) + uHeart * heart * 2.6;
  gl_FragColor = vec4(col * uGlow, 1.0);
  ${OUT}
}`,
    uniforms: {
      uNoise: night.uniforms.uNoise,
      uTime: night.uniforms.uTime,
      uSeed: { value: seed },
      uGlow: { value: 1 },
      uLean: { value: 0 },
      uEdge: { value: edge },
      uBody: { value: body },
      uHeart: { value: heart },
    },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
}

export interface Kagaribi {
  group: Group;
  update(time: number): void;
  dispose(): void;
}

export function createKagaribi(o: {
  plan: ShrinePlan;
  works: Joinery;
  night: Night;
  fire: PointLight;
  /** Embers at once. */
  embers: number;
}): Kagaribi {
  const { plan, works, night, fire } = o;
  const { x, z } = plan.fire;
  const top = plan.level + ROCK;
  // The rock: stacked worn slabs down into the water.
  const foot = plan.level - 0.55;
  const rock: Paint = { ...PAINTS.stone, color: PAINTS.stone.color.clone().multiplyScalar(0.32), cover: 0 };
  works.add(rock, new CylinderGeometry(0.27, 0.42, top - foot, 9), [x, (top + foot) / 2, z]);
  works.add(rock, new CylinderGeometry(0.21, 0.29, 0.06, 9), [x, top + 0.02, z], [0, 0.4, 0]);
  const iron = swept(PAINTS.iron);
  const up = new Vector3(0, 1, 0);
  const q = new Quaternion();
  const bar = (a: Vector3, b: Vector3, r: number) => {
    const g = new CylinderGeometry(r, r, a.distanceTo(b), 6);
    g.applyQuaternion(q.setFromUnitVectors(up, b.clone().sub(a).normalize()));
    const m = a.clone().add(b).multiplyScalar(0.5);
    works.add(iron, g.translate(x + m.x, top + m.y, z + m.z));
  };
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    bar(
      new Vector3(Math.cos(a) * 0.22, 0.03, Math.sin(a) * 0.22),
      new Vector3(Math.cos(a) * 0.1, BASKET + 0.02, Math.sin(a) * 0.1),
      0.016,
    );
  }
  const bars = 12;
  for (let i = 0; i < bars; i++) {
    const a = (i / bars) * Math.PI * 2;
    bar(
      new Vector3(Math.cos(a) * 0.12, BASKET, Math.sin(a) * 0.12),
      new Vector3(Math.cos(a) * 0.22, BASKET + 0.24, Math.sin(a) * 0.22),
      0.009,
    );
  }
  for (const [r, y] of [
    [0.12, BASKET],
    [0.17, BASKET + 0.12],
    [0.22, BASKET + 0.24],
    [0.16, 0.34],
  ] as const)
    works.add(iron, new TorusGeometry(r, 0.011, 5, 22), [x, top + y, z], [Math.PI / 2, 0, 0]);
  // The logs, burning.
  const ember: Paint = { color: PAINTS.window.color.clone().set("#ff5a16"), rough: 0.9, metal: 0, glow: 2.6, cover: 0 };
  const char: Paint = { ...ember, color: ember.color.clone().set("#2a120a"), glow: 0.4 };
  for (let i = 0; i < 6; i++)
    works.add(
      i % 2 ? ember : char,
      new CylinderGeometry(0.026, 0.032, 0.34, 7),
      [x + (hash(i, 1) - 0.5) * 0.08, top + BASKET + 0.06 + i * 0.026, z + (hash(i, 2) - 0.5) * 0.08],
      [Math.PI / 2 - 0.3 + 0.6 * hash(i, 3), 0, (i * Math.PI) / 3.1],
    );

  const group = new Group();
  const hearth = new Vector3(x, top + BASKET + 0.1, z);
  const card = flameCard();
  const tongues = [
    { size: [0.86, 1.22], seed: 0.1 },
    { size: [0.6, 0.8], seed: 0.55 },
  ].map(({ size, seed }) => {
    const m = flameMaterial(night, seed, FIRE);
    const mesh = new Mesh(card, m);
    mesh.position.copy(hearth);
    mesh.scale.set(size[0] as number, size[1] as number, 1);
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    group.add(mesh);
    return m;
  });

  // Embers: each a function of the time, in its shader.
  const dots = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(1, 1);
  dots.index = quad.index;
  dots.setAttribute("position", quad.getAttribute("position"));
  const seeds = new Float32Array(Math.max(1, o.embers) * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = hash(i, 71);
  dots.setAttribute("aSeed", new InstancedBufferAttribute(seeds, 4));
  dots.instanceCount = o.embers;
  const sparks = new ShaderMaterial({
    vertexShader: /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
varying vec3 vSpark;
varying vec2 vAt;
void main() {
  vAt = position.xy * 2.0;
  float life = 1.8 + 2.4 * aSeed.x;
  float age = fract(uTime / life + aSeed.y);
  float rise = age * (0.9 + 1.5 * aSeed.z);
  vec3 p = vec3(aSeed.w - 0.5, 0.0, aSeed.x - 0.5) * 0.2;
  // Up the draught, then off on the wind.
  p += vec3(0.3 * rise * rise + 0.14 * sin(uTime * 2.1 + aSeed.y * 40.0) * rise, rise, 0.16 * cos(uTime * 1.7 + aSeed.z * 40.0) * rise);
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  float size = (0.03 + 0.03 * aSeed.w) * (1.0 - age * 0.7) * length(modelMatrix[0].xyz);
  gl_Position = projectionMatrix * (view + vec4(position.xy * size, 0.0, 0.0));
  float blink = 0.6 + 0.4 * sin(uTime * 19.0 + aSeed.x * 60.0);
  vSpark = mix(vec3(1.0, 0.55, 0.18), vec3(0.9, 0.12, 0.02), age) * blink * (1.0 - age) * smoothstep(0.0, 0.06, age) * 7.0;
}`,
    fragmentShader: /* glsl */ `
varying vec3 vSpark;
varying vec2 vAt;
void main() {
  gl_FragColor = vec4(vSpark * smoothstep(1.0, 0.1, length(vAt)), 1.0);
  ${OUT}
}`,
    uniforms: { uTime: night.uniforms.uTime },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const embers = new Mesh(dots as BufferGeometry, sparks);
  embers.position.copy(hearth);
  embers.frustumCulled = false;
  embers.renderOrder = 6;
  if (o.embers) group.add(embers);

  // The light: just above the flames' heart (the bars below it would shade everything), fixed there.
  const lit = new Vector3(x, top + BASKET + 0.34, z);
  fire.position.copy(lit).multiplyScalar(plan.unit);
  fire.decay = DECAY;
  fire.distance = 0;
  // Its glow in the mist and on the water (the scene's light does the rest).
  const lamp = night.lamps.add({ at: lit, color: "#ff7a2a", power: 2.2, reach: 3.2, glow: 1.9 });
  return {
    group,
    update(t: number) {
      // The fire's breath: slow swells, quick flickers.
      const n =
        0.4 * Math.sin(t * 2.3) + 0.3 * Math.sin(t * 5.7 + 1.3) + 0.2 * Math.sin(t * 11.3 + 0.4) + 0.1 * Math.sin(t * 17.9);
      fire.intensity = LIGHT * plan.unit ** DECAY * (0.84 + 0.16 * n);
      fire.color.setRGB(1, 0.4 + 0.05 * n, 0.13 + 0.03 * n);
      night.lamps.shine(lamp, 0.86 + 0.18 * n);
    },
    dispose() {
      for (const m of [...tongues, sparks]) m.dispose();
      for (const g of [card, dots, quad]) g.dispose();
    },
  };
}
