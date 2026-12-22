/**
 * The city's smog (PLAN-AA), marched through at half resolution by the image chain the dioramas share (`imaging.ts`): thick
 * on the streets, in banks that roll between the towers, clear at our roof. It has no color of its own: it takes at every
 * step the light of the city there (`glow.ts`), so each sign, each street has its halo in it. The searchlights cross it, and
 * the lamps glow in it (both solved exactly along the sight: no steps to see). Over our roof there is none to march: only
 * the lamps' glow. At the lowest quality nothing is marched: the walls fade into it by themselves (`HAZE`).
 */
import { type PerspectiveCamera, type Scene, type Texture, Vector3, type WebGLRenderer } from "three";
import { ImageWithAir, ORDER } from "../common/imaging";
import { eachLamp, HALO } from "../common/lamps";
import type { BoardPost } from "../post";
import type { Quality } from "../quality";
import { AIR_GLSL, type Air, BEAMS } from "./air";
import { DECK, STREET } from "./plan";

const THICK = /* glsl */ `
/** How thick the smog is at a height over the streets, its banks aside. */
float smogOver(float h) {
  return 0.0045 + 0.07 * exp(-h / 5.5);
}
`;

const SMOG = /* glsl */ `
varying vec2 vUv;
${ORDER}
uniform sampler2D tDepth;
uniform sampler3D uVolume;
uniform mat4 uUnproject;
uniform vec3 uEye;
uniform float uHalo;
${AIR_GLSL}
${THICK}
float smogAt(vec3 p) {
  float h = p.y - (${STREET.toFixed(1)});
  vec3 q = p * vec3(0.05, 0.085, 0.05) + uTime * vec3(0.0045, -0.009, 0.003);
  float a = texture(uVolume, q).r;
  float b = texture(uVolume, q * 2.9 + vec3(a * 0.35)).r;
  float bank = smoothstep(0.47, 0.74, a * 0.68 + b * 0.32);
  return smogOver(h) + 0.1 * bank * smoothstep(1.0, 8.0, h) * smoothstep(25.0, 15.0, h);
}

void main() {
  vec4 c = uUnproject * vec4(vUv * 2.0 - 1.0, texture2D(tDepth, vUv).r * 2.0 - 1.0, 1.0);
  vec3 hit = c.xyz / c.w;
  vec3 ray = hit - uEye;
  float far = length(ray);
  ray /= far;
  float down = min(ray.y, -1e-3);
  vec3 light = vec3(0.0);
  float clear = 1.0;
  if (hit.y < ${(DECK - 0.2).toFixed(3)}) {
    float near = clamp((0.6 - uEye.y) / down, 0.0, far);
    float ds = (far - near) / float(STEPS);
    float t = near + ds * orderHere();
    for (int i = 0; i < STEPS; i++) {
      vec3 p = uEye + ray * t;
      float took = 1.0 - exp(-smogAt(p) * ds);
      light += clear * took * glowAt(p);
      clear *= 1.0 - took;
      t += ds;
    }
    // The searchlights: how much of each the sight crosses, brighter seen along it, dust drifting in it.
    for (int i = 0; i < ${BEAMS}; i++) {
      vec3 w = uEye - uBeamAt[i].xyz;
      float b = dot(ray, uBeamTo[i]);
      float d = dot(ray, w);
      float e = dot(uBeamTo[i], w);
      float den = max(1.0 - b * b, 1e-3);
      float along = clamp((e - b * d) / den, 0.0, 60.0);
      float on = max((b * e - d) / den, 0.0);
      float off = length(w + ray * on - uBeamTo[i] * along) / (along * uBeamAt[i].w + 0.12);
      float seen = smoothstep(0.6, -0.6, on - far);
      float dust = 0.6 + 0.8 * texture2D(uNoise, vec2(along * 0.06 - uTime * 0.02, float(i) * 0.31 + on * 0.02)).g;
      light += uBeamColor[i] * exp(-off * off * 3.0) * dust * seen * exp(-along * 0.035) * 0.055 / sqrt(den);
    }
  }
  // Each lamp's halo: the light it scatters towards the eye along the sight, up to what stands there.
  vec3 halo = vec3(0.0);
  vec2 foot = uEye.xz + ray.xz * (-uEye.y / down);
  ${eachLamp(
    "air",
    "foot",
    // (A lamp without a glow is in no list of the air's: nothing to divide by.)
    `vec3 l = uLampAt[i].xyz - uEye;
    float along = dot(l, ray);
    float d2 = dot(l, l) - along * along;
    float wide = ${HALO.toFixed(2)} * uLampColor[i].a;
    if (d2 > wide * wide) continue;
    // (A wide source, a screen, has no hot heart: its glow is even.)
    float d = sqrt(max(d2, 0.0) + mix(0.012, 0.9, smoothstep(1.0, 1.7, uLampColor[i].a)));
    float edge = 1.0 - d2 / (wide * wide);
    halo += uLampColor[i].rgb * edge * edge * (atan((far - along) / d) - atan(-along / d)) / d;`,
  )}
  gl_FragColor = vec4(light + halo * uHalo, clear);
}`;

/** The smog as a wall takes it by itself, where nothing is marched after the scene: a few steps from our roof down. */
export const HAZE_GLSL = /* glsl */ `
${THICK}
vec3 hazed(vec3 col, vec3 p, vec3 eye) {
  vec3 d = p - eye;
  float share = clamp((0.6 - eye.y) / min(d.y, -1e-3), 0.0, 1.0);
  vec3 from = eye + d * share;
  vec3 stride = (p - from) / 4.0;
  float ds = length(stride);
  float clear = 1.0;
  vec3 light = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 q = from + stride * (float(i) + 0.5);
    float took = 1.0 - exp(-(smogOver(q.y - (${STREET.toFixed(1)})) + 0.012) * ds);
    light += clear * took * glowAt(q);
    clear *= 1.0 - took;
  }
  return col * clear + light;
}
`;

/** The city's image: its smog, and the picture's look. */
export function cityImage(
  renderer: WebGLRenderer,
  world: Scene,
  camera: PerspectiveCamera,
  air: Air,
  volume: Texture,
  quality: Quality,
  samples: number,
): BoardPost {
  const high = quality === "high";
  return new ImageWithAir({
    renderer,
    world,
    camera,
    unit: air.uniforms.uUnit,
    samples,
    air: {
      fragment: SMOG,
      uniforms: {
        ...air.uniforms,
        uVolume: { value: volume },
        uHalo: { value: 0.02 },
      },
      defines: { STEPS: high ? 14 : 7 },
    },
    shade: high ? { reach: 0.6, taps: 10, strength: "7.0", floor: () => STREET } : null,
    bloom: { threshold: 0.8, strength: 0.36, spread: 0.66 },
    // The shadows towards a cold teal, the lights towards a pale rose.
    grade: { shadows: new Vector3(0.9, 0.99, 1.14), lights: new Vector3(1.03, 0.99, 1.0), saturation: 1.12, vignette: 0.34 },
  });
}
