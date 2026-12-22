/**
 * The shrine's mist (PLAN-Z), marched through at half resolution by the image chain the dioramas share (`imaging.ts`).
 *
 * It is a volume, not a picture laid over the scene: a bank on the bay, thick at the water and thinning upwards, spilling
 * over the stage's edge as a thin veil (the cards stay clear); it drifts and rolls (a cube of noise), takes the moonlight
 * that the clouds and the boughs let through (shafts) and glows around each lamp (the light scattered along the view,
 * solved exactly: no steps to see). It stops at what stands in it. Every noise comes from a texture (`noise.ts`): the same
 * mist with every graphics driver.
 */
import {
  type DirectionalLight,
  Matrix4,
  type PerspectiveCamera,
  type PointLight,
  type Scene,
  type Texture,
  Vector2,
  Vector3,
  type Vector4,
  type WebGLRenderer,
} from "three";
import { ImageWithAir, ORDER } from "../common/imaging";
import { eachLamp, HALO } from "../common/lamps";
import type { BoardPost } from "../post";
import type { Quality } from "../quality";
import { NIGHT_GLSL, type Night } from "./night";

/** The mist's and the picture's look. */
export interface HazeLook {
  /** The moonlight in the mist, the sky's light in it. */
  moon: Vector3;
  sky: Vector3;
  /** How thick on the bay, and over the stage. */
  bank: number;
  veil: number;
  /** The lamps' glow in it. */
  glow: number;
  /** The fire's light in it, one unit away (diorama units). */
  fire: Vector3;
}

/** The lights whose shadows cut shafts in the mist, at the highest quality: the moon, the fire. */
export interface HazeLights {
  key: DirectionalLight;
  fire: PointLight;
}

/** What the mist needs to know of the place (diorama units; the water's level is the night's `uWaterY`). */
export interface HazePlace {
  stage: Vector4;
  deck: number;
}

const MIST = /* glsl */ `
varying vec2 vUv;
${ORDER}
uniform sampler2D tDepth;
uniform sampler3D uVolume;
uniform mat4 uUnproject;
uniform vec3 uEye;
uniform vec4 uStage;
uniform float uDeck;
uniform vec3 uMoonLight;
uniform vec3 uSkyLight;
uniform float uBank;
uniform float uVeil;
uniform float uGlow;
${NIGHT_GLSL}
/** Height of the mist's highest billows over the water. */
const float TOP = 1.9;
const vec3 GRAIN = vec3(0.078, 0.1, 0.104);
/** How high a bank stands where the slow noise reads a. */
float bankTop(float a) {
  return (a - 0.44) * 6.4;
}

/** How thick the mist is (x) and how much of the moonlight comes down through it to there (y). */
vec2 mistAt(vec3 p) {
  float h = p.y - uWaterY;
  vec2 o = max(uStage.xy - p.xz, p.xz - uStage.zw);
  float outside = smoothstep(-0.75, 0.55, max(o.x, o.y));
  // Banks rolling over the bay: a slow noise raises their tops, a finer one carried across them billows and frays them.
  vec3 q = p * GRAIN + uTime * vec3(0.0052, 0.0, 0.003);
  float a = texture(uVolume, q).r;
  float b = texture(uVolume, q * 3.3 + vec3(a * 0.4) - uTime * vec3(0.0055, 0.0085, -0.0065)).r;
  float over = bankTop(a) + (b - 0.5) * 1.7 - h;
  float bank = smoothstep(0.0, 0.7, over) + 0.16 * exp(-h * 4.0) * smoothstep(0.35, 0.65, b);
  // A thin sheet of it slides over the stage.
  float hd = p.y - uDeck;
  float sheet = exp(-abs(hd - 0.05) * 5.5) * step(0.0, hd) * smoothstep(0.42, 0.7, a * 0.5 + b * 0.5);
  // Towards the moon: how much of the bank stands in the way.
  vec3 way = uMoonDir * 0.55;
  float deep = max(0.0, bankTop(texture(uVolume, q + way * GRAIN).r) + (b - 0.5) * 0.9 - h - way.y);
  return vec2(mix(uVeil * sheet, uBank * bank, outside), exp(-deep * 1.5 - max(0.0, over) * 0.35));
}

#ifdef SHAFTS
// The shadows the moon and the fire cast through the mist.
uniform sampler2DShadow uMoonMap;
uniform mat4 uMoonMatrix;
uniform samplerCubeShadow uFireMap;
uniform vec3 uFireAt;
uniform vec3 uFireLight;
uniform vec2 uFireRange;
float moonSeen(vec3 p) {
  vec3 c = (uMoonMatrix * vec4(p, 1.0)).xyz;
  return any(greaterThan(abs(c - 0.5), vec3(0.5))) ? 1.0 : texture(uMoonMap, vec3(c.xy, c.z - 0.0015));
}
float fireSeen(vec3 d) {
  vec3 m = abs(d);
  float z = max(m.x, max(m.y, m.z));
  float depth = uFireRange.y * (z - uFireRange.x) / (z * (uFireRange.y - uFireRange.x));
  return z < uFireRange.x ? 1.0 : texture(uFireMap, vec4(normalize(d), depth - 0.002));
}
#endif

void main() {
  vec4 c = uUnproject * vec4(vUv * 2.0 - 1.0, texture2D(tDepth, vUv).r * 2.0 - 1.0, 1.0);
  vec3 ray = c.xyz / c.w - uEye;
  float far = length(ray);
  ray /= far;
  // The water is not in the depth (it is drawn without): the mist lies on its surface.
  float down = min(ray.y, -1e-3);
  far = min(far, (uWaterY - uEye.y) / down);
  float near = clamp((uWaterY + TOP - uEye.y) / down, 0.0, far);
  float ds = (far - near) / float(STEPS);
  float t = near + ds * orderHere();
  // Brighter towards the moon: droplets scatter forwards.
  float towards = dot(ray, uMoonDir);
  float phase = 0.35 + 0.84 / pow(1.36 - 1.2 * towards, 1.5);
  vec3 light = vec3(0.0);
  float clear = 1.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = uEye + ray * t;
    vec2 m = mistAt(p);
    if (m.x > 0.004) {
      float took = 1.0 - exp(-m.x * ds);
      float moon = m.y * moonPass(p, 2.2);
      vec3 lit = uSkyLight * (0.45 + 0.55 * m.y);
      #ifdef SHAFTS
      moon *= moonSeen(p);
      vec3 d = p - uFireAt;
      float d2 = dot(d, d);
      if (d2 < 64.0) lit += uFireLight * fireSeen(d) * (1.0 - d2 / 64.0) / (0.3 + d2);
      #endif
      light += clear * took * (lit + uMoonLight * phase * moon);
      clear *= 1.0 - took;
    }
    t += ds;
  }
  // Each lamp's halo: the light it scatters towards the eye along the ray, up to what stands there.
  vec3 halo = vec3(0.0);
  vec2 foot = uEye.xz + ray.xz * ((uWaterY - uEye.y) / down);
  ${eachLamp(
    "air",
    "foot",
    // (A lamp without a glow is in no list of the mist's: nothing to divide by.)
    `vec3 l = uLampAt[i].xyz - uEye;
    float along = dot(l, ray);
    float d2 = dot(l, l) - along * along;
    float wide = ${HALO.toFixed(2)} * uLampColor[i].a;
    if (d2 > wide * wide) continue;
    float d = sqrt(max(d2, 0.0) + 0.012);
    float edge = 1.0 - d2 / (wide * wide);
    halo += uLampColor[i].rgb * edge * edge * (atan((far - along) / d) - atan(-along / d)) / d;`,
  )}
  // Brighter where the mist is thick, never quite gone.
  halo *= uGlow * (0.4 + 1.5 * (1.0 - clear));
  gl_FragColor = vec4(light + halo, clear);
}`;

/** The shrine's image: its mist, and the picture's look. */
export function shrineImage(
  renderer: WebGLRenderer,
  world: Scene,
  camera: PerspectiveCamera,
  night: Night,
  volume: Texture,
  look: HazeLook,
  place: HazePlace,
  lights: HazeLights,
  quality: Quality,
  samples: number,
): BoardPost {
  const high = quality === "high";
  const { key, fire } = lights;
  const toWorld = new Matrix4();
  const shafts = {
    uMoonMap: { value: null as Texture | null },
    uMoonMatrix: { value: new Matrix4() },
    uFireMap: { value: null as Texture | null },
    uFireAt: { value: new Vector3() },
    uFireRange: { value: new Vector2(1, 100) },
  };
  return new ImageWithAir({
    renderer,
    world,
    camera,
    unit: night.uniforms.uUnit,
    samples,
    air: {
      fragment: MIST,
      uniforms: {
        ...night.uniforms,
        ...shafts,
        uVolume: { value: volume },
        uStage: { value: place.stage },
        uDeck: { value: place.deck },
        uMoonLight: { value: look.moon },
        uSkyLight: { value: look.sky },
        uBank: { value: look.bank },
        uVeil: { value: look.veil },
        uGlow: { value: look.glow },
        uFireLight: { value: look.fire },
      },
      defines: high ? { STEPS: 16, SHAFTS: 1 } : { STEPS: 8 },
      /** The shadow maps the scene has just drawn, read from the diorama's places. */
      aim: high
        ? (unit) => {
            shafts.uMoonMap.value = key.shadow.map?.depthTexture ?? null;
            shafts.uMoonMatrix.value.copy(key.shadow.matrix).multiply(toWorld.makeScale(1 / unit, 1 / unit, 1 / unit));
            shafts.uFireMap.value = fire.shadow.map?.depthTexture ?? null;
            shafts.uFireAt.value.copy(fire.position).multiplyScalar(unit);
            shafts.uFireRange.value.set(fire.shadow.camera.near * unit, fire.shadow.camera.far * unit);
          }
        : undefined,
    },
    // The water is not in the depth (it is drawn without): what lies under it has no shade of its own.
    shade: high ? { reach: 0.55, taps: 12, strength: "9.0", floor: () => night.uniforms.uWaterY.value } : null,
    bloom: { threshold: 0.75, strength: 0.34, spread: 0.62 },
    // The shadows towards the night's blue, the lights towards the lanterns' gold.
    grade: { shadows: new Vector3(0.86, 0.98, 1.16), lights: new Vector3(1.05, 1.0, 0.93), saturation: 1.12, vignette: 0.4 },
  });
}
