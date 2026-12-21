/**
 * The shrine's night sky (PLAN-X, redrawn in PLAN-Z). The camera looks down at the table and never sees it: the bay
 * mirrors it (`NIGHT_SKY`, drawn per pixel by the water: the moon and its halo, the clouds it lights, stars), and it
 * lights the scenery (`skyEnvironment`: the same sky with the lanterns' glow along the horizon, baked once).
 */
import {
  BackSide,
  Color,
  Mesh,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  type WebGLRenderer,
} from "three";
import { NIGHT_GLSL, type Night } from "./night";

/** The sky's colors: overhead, along the horizon, the moon's light. */
export const SKY = { zenith: new Color("#030916"), horizon: new Color("#12284a"), moon: new Color("#e9f0ff") };

/** Needs `NIGHT_GLSL` before it. */
export const NIGHT_SKY = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uMoonColor;
uniform float uMoonShine;
/** The sky in a direction (up); soft: how blurred the mirror is that shows it. */
vec3 nightSky(vec3 d, float soft) {
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
  // Clouds on a plane far above, thin, lit by the moon near it.
  vec2 q = d.xz / (h + 0.22);
  float n = texture2D(uNoise, q * 0.07 + uTime * vec2(0.0011, 0.0006)).r * 0.62 + texture2D(uNoise, q * 0.21 - uTime * vec2(0.0007, 0.0012)).g * 0.38;
  float cloud = smoothstep(0.42, 0.74, n);
  float near = max(dot(d, uMoonDir), 0.0);
  float a = acos(min(near, 1.0));
  float clear = 1.0 - 0.8 * cloud;
  col += vec3(0.05, 0.075, 0.12) * cloud * (0.35 + 1.9 * exp(-a * 3.2)) * uMoonShine;
  // Stars, in the clear sky.
  float star = texture2D(uNoise, d.xz / (1.0 + d.y) * 1.9).a;
  col += vec3(0.7, 0.8, 1.0) * smoothstep(0.985, 1.0, star) * smoothstep(0.1, 0.5, h) * clear * 0.5 * (1.0 - soft);
  // The moon: its disc (darker seas on it), its halo.
  float disc = smoothstep(0.021 + soft * 0.02, 0.019 - soft * 0.012, a);
  float seas = texture2D(uNoise, (d.xz - uMoonDir.xz) * 9.0 + 0.3).r;
  col += uMoonColor * uMoonShine * clear * (disc * (5.5 - 3.0 * smoothstep(0.45, 0.65, seas)) + 0.5 * exp(-a * 17.0) + 0.12 * exp(-a * 4.5));
  return col;
}
`;

export function skyUniforms() {
  return {
    uZenith: { value: SKY.zenith },
    uHorizon: { value: SKY.horizon },
    uMoonColor: { value: SKY.moon },
    uMoonShine: { value: 1 },
  };
}

/**
 * The sky and, along the horizon, the glow of the lanterns around the stage, baked into an environment map: what the
 * lacquer, the wet wood and the bronze reflect.
 */
export function skyEnvironment(renderer: WebGLRenderer, night: Night): { texture: Texture; dispose(): void } {
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
varying vec3 vDir;
${NIGHT_GLSL}
${NIGHT_SKY}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = d.y > 0.0 ? nightSky(d, 0.6) : mix(uHorizon * 0.5, vec3(0.01, 0.012, 0.016), clamp(-d.y * 3.0, 0.0, 1.0));
  // Lanterns all around, low; the fire on the left.
  float turn = atan(d.z, d.x);
  float row = pow(0.5 + 0.5 * cos(turn * 14.0), 6.0) * exp(-pow((d.y - 0.12) * 11.0, 2.0));
  col += vec3(1.0, 0.55, 0.22) * row * 1.5;
  col += vec3(1.0, 0.42, 0.13) * exp(-pow(distance(d, normalize(vec3(-1.0, 0.25, -0.35))) * 3.4, 2.0)) * 1.6;
  gl_FragColor = vec4(col, 1.0);
}`,
    uniforms: { ...night.uniforms, ...skyUniforms() },
    side: BackSide,
    depthWrite: false,
  });
  const dome = new Mesh(new SphereGeometry(20, 48, 24), material);
  const bake = new Scene();
  bake.add(dome);
  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(bake, 0, 0.1, 100);
  pmrem.dispose();
  dome.geometry.dispose();
  material.dispose();
  return { texture: target.texture, dispose: () => target.dispose() };
}

/**
 * The moon's strength at a time: clouds thicken and thin over the whole bay, from 1 (clear) down to about 0.5, slow
 * swells of a minute or two (the clouds' own shadows cross the stage: `cloudPass`, `night.ts`).
 */
export function moonlight(t: number): number {
  const n = 0.5 + 0.3 * Math.sin(t * 0.05 + 1.3) + 0.2 * Math.sin(t * 0.09 + 0.4) + 0.1 * Math.sin(t * 0.17);
  const cover = Math.min(1, Math.max(0, (n - 0.4) / 0.5));
  return 1 - 0.5 * cover * cover * (3 - 2 * cover);
}
