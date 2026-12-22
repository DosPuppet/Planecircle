/**
 * The hearth's fire (PLAN-AB): a volume of flame marched through in its own box, not a picture on a card: tongues that
 * rise from the logs, torn by a cube of noise carried upwards, hot at their heart and thin at their tips, seen from every
 * side and in front of what burns; above it, sparks in the draught. The light it gives is the room's (`room.ts`).
 */
import {
  AddEquation,
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  CustomBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  type Texture,
  Vector3,
} from "three";
import { hash } from "../common/noise";
import type { Room } from "./room";

/** For a shader that gives light: the tones mapped here only when there is no post-processing. */
export const OUT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>`;

/** The fire's box: half its width, its height, half its depth. */
export const FIRE = { w: 1.05, h: 1.95, d: 0.62 } as const;

const FLAMES = /* glsl */ `
varying vec3 vAt;
uniform sampler3D uVolume;
uniform sampler2D uNoise;
uniform float uTime;
uniform vec3 uFrom;
uniform float uFlare;
const vec3 HALF = vec3(${FIRE.w.toFixed(2)}, ${(FIRE.h / 2).toFixed(3)}, ${FIRE.d.toFixed(2)});

/** How hot the fire is at a place (over 0: flame), its foot at y = 0. */
float heatAt(vec3 p) {
  float h = p.y / ${FIRE.h.toFixed(2)};
  // The draught carries the noise up, faster as it rises; two sizes of eddies, the small ones carried across the large.
  vec3 q = vec3(p.x * 0.3, p.y * 0.2 - uTime * 0.36, p.z * 0.3 + uTime * 0.02);
  float a = texture(uVolume, q).r;
  float b = texture(uVolume, q * 2.7 + vec3(a * 0.6, -uTime * 0.38, 0.4)).r;
  float n = a * 0.62 + b * 0.38 - 0.5;
  vec2 s = p.xz + (vec2(a, b) - 0.5) * vec2(1.35, 0.7) * h;
  // The tongues: each from its own place on the logs, as tall as its own breath makes it.
  float f = -1.0;
  for (int i = 0; i < 6; i++) {
    float k = float(i);
    vec2 foot = vec2(-0.66 + 0.265 * k, 0.17 * sin(k * 2.4));
    float breath = texture2D(uNoise, vec2(k * 0.173 + 0.05, uTime * 0.06)).r;
    float mid = 1.0 - abs(k - 2.5) / 3.6;
    float tall = (0.42 + 0.95 * mid) * (0.55 + 0.95 * breath) * uFlare;
    float r = 0.2 + 0.13 * mid;
    float up = p.y / tall;
    // A drop: round at its foot, drawn out to a point.
    float wide = r * sqrt(clamp(up * 5.0 + 0.35, 0.0, 1.0)) * max(0.0, 1.0 - up * up * 0.9);
    f = max(f, 1.0 - length((s - foot) * vec2(1.0, 0.9)) / max(wide, 0.02) + 0.12 * (1.0 - up));
  }
  // The bed of the fire, all along the logs.
  float bed = 1.0 - length(vec2(p.x / 0.85, p.z / 0.42)) - p.y * 3.4;
  f = max(f, bed * 1.4);
  return f + n * (2.1 + 3.4 * h);
}

void main() {
  vec3 ray = normalize(vAt - uFrom);
  // Where the sight enters and leaves the box.
  vec3 inv = 1.0 / ray;
  vec3 t0 = (-HALF - uFrom) * inv;
  vec3 t1 = (HALF - uFrom) * inv;
  vec3 lo = min(t0, t1);
  vec3 hi = max(t0, t1);
  float near = max(max(lo.x, max(lo.y, lo.z)), 0.0);
  float far = min(hi.x, min(hi.y, hi.z));
  if (far <= near) discard;
  float ds = (far - near) / float(STEPS);
  // Each pixel starts at its own place: no layers to see.
  float t = near + ds * texelFetch(uNoise, ivec2(gl_FragCoord.xy) & 255, 0).a;
  vec3 light = vec3(0.0);
  float clear = 1.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = uFrom + ray * t;
    p.y += HALF.y;
    float f = heatAt(p);
    // Fading before the box's sides.
    vec2 side = 1.0 - smoothstep(0.78, 1.0, abs(p.xz) / HALF.xz);
    f = f * side.x * side.y - (1.0 - side.x * side.y) * 0.5;
    if (f > 0.0) {
      float heat = clamp(f, 0.0, 1.4);
      vec3 hue = mix(vec3(1.0, 0.07, 0.004), vec3(1.0, 0.2, 0.014), smoothstep(0.0, 0.35, heat));
      hue = mix(hue, vec3(1.0, 0.36, 0.045), smoothstep(0.3, 0.85, heat));
      hue = mix(hue, vec3(1.0, 0.58, 0.15), smoothstep(0.8, 1.35, heat));
      float thick = smoothstep(0.0, 0.3, heat);
      float took = 1.0 - exp(-thick * ds * 5.0);
      light += clear * took * hue * (0.9 + 2.6 * heat * heat);
      clear *= 1.0 - took * 0.8;
    }
    t += ds;
  }
  gl_FragColor = vec4(light, 1.0 - clear);
  ${OUT}
}`;

export interface Fire {
  meshes: Mesh[];
  update(time: number, flare: number): void;
  dispose(): void;
}

/** The fire, its foot at `at`, turned by `turn` (plan units); `eye`: the viewer. */
export function createFire(o: {
  room: Room;
  volume: Texture;
  at: Vector3;
  turn: number;
  eye: { value: Vector3 };
  steps: number;
  sparks: number;
}): Fire {
  const { room, at, turn, eye } = o;
  const box = new BoxGeometry(FIRE.w * 2, FIRE.h, FIRE.d * 2);
  const from = { value: new Vector3() };
  const flare = { value: 1 };
  const flames = new ShaderMaterial({
    vertexShader: /* glsl */ `
varying vec3 vAt;
void main() {
  vAt = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: FLAMES,
    uniforms: {
      uVolume: { value: o.volume },
      uNoise: room.uniforms.uNoise,
      uTime: room.uniforms.uTime,
      uFrom: from,
      uFlare: flare,
    },
    defines: { STEPS: o.steps },
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const mesh = new Mesh(box, flames);
  mesh.position.set(at.x, at.y + FIRE.h / 2, at.z);
  mesh.rotation.y = turn;
  mesh.renderOrder = 6;
  const back = new Matrix4();

  // The sparks: each a function of the time, in its shader.
  const dots = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(1, 1);
  dots.index = quad.index;
  dots.setAttribute("position", quad.getAttribute("position"));
  const seeds = new Float32Array(Math.max(1, o.sparks) * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = hash(i, 71);
  dots.setAttribute("aSeed", new InstancedBufferAttribute(seeds, 4));
  dots.instanceCount = o.sparks;
  const glow = new ShaderMaterial({
    vertexShader: /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
varying vec3 vSpark;
varying vec2 vAt;
void main() {
  vAt = position.xy * 2.0;
  float life = 1.4 + 2.2 * aSeed.x;
  float age = fract(uTime / life + aSeed.y);
  float turn = floor(uTime / life + aSeed.y) * 2.4;
  float rise = age * (0.9 + 1.3 * aSeed.z);
  vec3 p = vec3((aSeed.w - 0.5) * 1.3, 0.1, (aSeed.x - 0.5) * 0.5);
  // Up the draught, some of them out into the room.
  float out_ = step(0.55, fract(aSeed.w * 7.0 + turn));
  p += vec3(0.16 * sin(uTime * 2.6 + aSeed.y * 40.0 + turn) * rise, rise * (1.0 - 0.45 * age * out_), 0.1 * cos(uTime * 2.1 + aSeed.z * 40.0) * rise + out_ * (0.5 + 1.1 * aSeed.y) * age);
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  float size = (0.02 + 0.022 * aSeed.w) * (1.0 - age * 0.6) * length(modelMatrix[0].xyz);
  gl_Position = projectionMatrix * (view + vec4(position.xy * size, 0.0, 0.0));
  float blink = 0.6 + 0.4 * sin(uTime * 19.0 + aSeed.x * 60.0);
  vSpark = mix(vec3(1.0, 0.55, 0.18), vec3(0.95, 0.14, 0.02), age) * blink * (1.0 - age) * smoothstep(0.0, 0.06, age) * 9.0;
}`,
    fragmentShader: /* glsl */ `
varying vec3 vSpark;
varying vec2 vAt;
void main() {
  gl_FragColor = vec4(vSpark * smoothstep(1.0, 0.1, length(vAt)), 1.0);
  ${OUT}
}`,
    uniforms: { uTime: room.uniforms.uTime },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const sparks = new Mesh(dots as BufferGeometry, glow);
  sparks.position.copy(at);
  sparks.rotation.y = turn;
  sparks.frustumCulled = false;
  sparks.renderOrder = 7;
  return {
    meshes: o.sparks ? [mesh, sparks] : [mesh],
    update(_time, strong) {
      flare.value = strong;
      // The viewer, in the box's own axes.
      mesh.updateMatrix();
      from.value.copy(eye.value).applyMatrix4(back.copy(mesh.matrix).invert());
    },
    dispose() {
      for (const g of [box, dots, quad]) g.dispose();
      flames.dispose();
      glow.dispose();
    },
  };
}
