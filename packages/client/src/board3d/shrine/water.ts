/**
 * The bay's water (PLAN-X, rewritten in PLAN-Z): a dark mirror at night. Per pixel: ripples from a tiled map of slopes
 * (with its mipmaps: smooth far away, never a static of white pixels), rings around what stands in the water, the sky
 * and the moon's path in them, each lamp's light drawn out on the surface; above the lowest quality, a planar
 * reflection of the scenery (`../planar.ts`), never of the cards (their layer is not in it). Dark where it is deep,
 * clear over the shores (the koi show through); by the season, thin ice, petals or leaves gather along the shores and
 * the posts. A slow tide floods and uncovers the shores.
 */
import {
  Color,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  type Object3D,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  type Texture,
  UnsignedByteType,
  Vector3,
  Vector4,
} from "three";
import { planarReflection, REFLECT } from "../planar";
import { eachLamp, WATER_REACH } from "./lamps";
import { NIGHT_GLSL, type Night } from "./night";
import { fractal } from "./noise";
import type { ShrinePlan } from "./plan";
import { NIGHT_SKY, skyUniforms } from "./sky";

/** The deep water's color (what lies under it is tinted towards it). */
export const DEEP = "#04101a";

/** What floats on the water, by the season. */
export interface Floating {
  /** Its picture, tiled every `tile` units (transparent where the water shows). */
  map: Texture;
  tile: number;
  /** How far from the shores it gathers (units), and how much there is on open water (0 to 1). */
  gather: number;
  open: number;
}

/** Something standing in the water: a post, a rock (a circle at the water's level). */
export interface Post {
  x: number;
  z: number;
  r: number;
}

/** The tide: a slow breath of the bay, two minutes from high to high. */
export function tideAt(time: number): number {
  return 0.04 * Math.sin((time * 2 * Math.PI) / 120);
}

const SLOPES = 256;

/** The ripples: the slopes of a tiled fractal surface (R, G), and of a finer one (B, A), about 0.5. */
function slopeMap(): DataTexture {
  const pixels = new Uint8Array(SLOPES * SLOPES * 4);
  for (const [pair, surface] of [fractal(SLOPES, 1, 5, 4, 211), fractal(SLOPES, 1, 9, 4, 307)].entries()) {
    const at = (x: number, y: number) => surface[((y + SLOPES) % SLOPES) * SLOPES + ((x + SLOPES) % SLOPES)] as number;
    for (let y = 0; y < SLOPES; y++)
      for (let x = 0; x < SLOPES; x++) {
        const i = (y * SLOPES + x) * 4 + pair * 2;
        pixels[i] = Math.max(0, Math.min(255, Math.round(127.5 + (at(x + 1, y) - at(x - 1, y)) * 1500)));
        pixels[i + 1] = Math.max(0, Math.min(255, Math.round(127.5 + (at(x, y + 1) - at(x, y - 1)) * 1500)));
      }
  }
  const t = new DataTexture(pixels, SLOPES, SLOPES, RGBAFormat, UnsignedByteType);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const SHORE = 384;

/**
 * What the water touches, seen from above: the ground's height (R), the distance to the nearest post or rock (G, up to
 * 1.2 units) and the way away from it (B, A).
 */
function shoreMap(plan: ShrinePlan, posts: Post[], extent: Vector4): DataTexture {
  const data = new Uint16Array(SHORE * SHORE * 4);
  const dx = (extent.z - extent.x) / SHORE;
  const dz = (extent.w - extent.y) / SHORE;
  const near = new Float32Array(SHORE * SHORE).fill(1.2);
  const way = new Float32Array(SHORE * SHORE * 2);
  for (const p of posts) {
    const reach = p.r + 1.2;
    const i0 = Math.max(0, Math.floor((p.x - reach - extent.x) / dx));
    const i1 = Math.min(SHORE - 1, Math.ceil((p.x + reach - extent.x) / dx));
    const j0 = Math.max(0, Math.floor((p.z - reach - extent.y) / dz));
    const j1 = Math.min(SHORE - 1, Math.ceil((p.z + reach - extent.y) / dz));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = extent.x + (i + 0.5) * dx - p.x;
        const z = extent.y + (j + 0.5) * dz - p.z;
        const d = Math.hypot(x, z);
        const k = j * SHORE + i;
        if (d - p.r >= (near[k] as number)) continue;
        near[k] = d - p.r;
        way[k * 2] = d > 1e-4 ? x / d : 0;
        way[k * 2 + 1] = d > 1e-4 ? z / d : 0;
      }
  }
  for (let j = 0; j < SHORE; j++)
    for (let i = 0; i < SHORE; i++) {
      const k = j * SHORE + i;
      data[k * 4] = DataUtils.toHalfFloat(plan.height(extent.x + (i + 0.5) * dx, extent.y + (j + 0.5) * dz));
      data[k * 4 + 1] = DataUtils.toHalfFloat(near[k] as number);
      data[k * 4 + 2] = DataUtils.toHalfFloat(way[k * 2] as number);
      data[k * 4 + 3] = DataUtils.toHalfFloat(way[k * 2 + 1] as number);
    }
  const t = new DataTexture(data, SHORE, SHORE, RGBAFormat, HalfFloatType);
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

const FRAGMENT = /* glsl */ `
varying vec3 vPlace;
uniform sampler2D uSlopes;
uniform sampler2D uShore;
uniform vec4 uShoreAt;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uMoonLight;
uniform vec3 uSkyLight;
uniform float uChop;
#ifdef FLOATING
uniform sampler2D uFloating;
uniform vec3 uFloatingAt;
#endif
#ifdef PLANAR
uniform sampler2D uReflect;
uniform mat4 uReflectMatrix;
#endif
${NIGHT_GLSL}
${NIGHT_SKY}

void main() {
  vec2 p = vPlace.xz;
  vec4 shore = texture2D(uShore, (p - uShoreAt.xy) * uShoreAt.zw);
  float depth = vPlace.y - shore.r;
  // Three layers of ripples, their crests along the bay's width (long and flat, as water's are): a slow swell, waves
  // across it, a shiver where the wind touches down.
  vec2 swell = texture2D(uSlopes, p * vec2(0.031, 0.083) + uTime * vec2(0.0021, 0.0062)).rg - 0.5;
  vec2 waves = texture2D(uSlopes, p * vec2(0.093, 0.247) + uTime * vec2(-0.0061, 0.0143)).ba - 0.5;
  vec2 wind = texture2D(uSlopes, p * vec2(0.29, 0.81) + uTime * vec2(0.013, 0.041)).rg - 0.5;
  float gust = smoothstep(0.38, 0.72, texture2D(uNoise, p * 0.03 + uTime * vec2(0.006, 0.003)).g);
  vec2 slope = (swell * 0.42 + waves * 0.46 + wind * (0.1 + 0.55 * gust)) * vec2(0.45, 1.0) * uChop * smoothstep(0.0, 0.5, depth);
  // Rings around the posts and the rocks, spreading.
  float ring = max(0.0, 1.0 - shore.g / 1.1);
  slope += shore.ba * sin(shore.g * 31.0 - uTime * 2.6) * ring * ring * ring * 0.22 * uChop;

  float still = 0.0;
  vec4 raft = vec4(0.0);
  #ifdef FLOATING
  // What floats gathers along the shores and the posts, thins out on the open water, drifts.
  float edge = min(shore.g, depth * 1.15 + 0.05);
  float patchy = texture2D(uNoise, p * 0.09 + 0.37).g - 0.5;
  float room = smoothstep(uFloatingAt.y, uFloatingAt.y * 0.35, edge + patchy * uFloatingAt.y * 1.1);
  float amount = max(room, uFloatingAt.z * smoothstep(0.42, 0.7, texture2D(uNoise, p * 0.045 + uTime * 0.0008).r));
  vec2 drift = uTime * vec2(0.004, 0.0025) + waves * 0.05;
  raft = texture2D(uFloating, p / uFloatingAt.x + drift);
  // Thinner towards the open water, in patches.
  raft.a *= smoothstep(0.08, 0.6, amount);
  still = raft.a;
  slope *= 1.0 - 0.85 * still;
  #endif

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 V = normalize(cameraPosition * uUnit - vPlace);
  float facing = max(dot(N, V), 0.0);
  // A mirror from higher up than real water is: the night shows in it.
  float mirror = 0.34 + 0.66 * pow(1.0 - facing, 2.6);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 seen = nightSky(R, 0.25);
  #ifdef PLANAR
  vec4 at = uReflectMatrix * vec4((vPlace - vec3(slope.x, 0.0, slope.y) * 1.5) / uUnit, 1.0);
  vec4 scenery = texture2DProj(uReflect, at);
  seen = mix(seen, scenery.rgb, clamp(scenery.a, 0.0, 1.0));
  #endif

  // The moon's path: its light on the facets turned the right way.
  vec3 H = normalize(uMoonDir + V);
  float nh = max(dot(N, H), 0.0);
  float a2 = 0.0016;
  float q = nh * nh * (a2 - 1.0) + 1.0;
  float share = moonPass(vPlace, 3.0);
  vec3 glade = uMoonLight * share * a2 / (3.1416 * q * q) * 0.012;

  // The lamps: drawn out on the surface, and a glow in the water under them.
  vec3 lights = vec3(0.0);
  vec3 lit = vec3(0.0);
  float b2 = 0.012;
  ${eachLamp(
    "water",
    "p",
    `vec3 d = uLampAt[i].xyz - vPlace;
    float d2 = dot(d, d);
    float reach = uLampAt[i].w * ${WATER_REACH.toFixed(2)};
    if (d2 > reach * reach) continue;
    vec3 L = d * inversesqrt(d2 + 1e-4);
    vec3 light = uLampColor[i].rgb * lampFall(d2, reach);
    float lh = max(dot(N, normalize(L + V)), 0.0);
    float lq = lh * lh * (b2 - 1.0) + 1.0;
    // (Not the ones hidden under the trees: they have no glow.)
    lights += light * step(0.01, uLampColor[i].a) * b2 / (3.1416 * lq * lq) * 0.35;
    lit += light * max(L.y, 0.0);`,
  )}

  float shallow = 1.0 - smoothstep(0.0, 1.0, depth);
  vec3 daylight = uSkyLight + uMoonLight * share * uMoonDir.y * 0.32 + lit * 0.32;
  vec3 body = mix(uDeep, uShallow, shallow * 0.8) * (0.35 + daylight);
  vec3 col = body * (1.0 - mirror) + seen * mirror + glade + lights * (0.5 + mirror);
  float alpha = mix(0.96, 0.42, shallow * shallow);
  alpha = max(alpha, clamp(max(lights.r, glade.b), 0.0, 1.0));
  // The water's edge: a thin broken line, breathing with the swell.
  float line = 1.0 - smoothstep(0.0, 0.055, abs(depth - 0.03 - 0.02 * sin(uTime * 0.8 + p.x * 2.0 + p.y)));
  line *= smoothstep(0.35, 0.65, texture2D(uNoise, p * 0.6 + uTime * 0.01).b);
  col = mix(col, vec3(0.5, 0.58, 0.68) * daylight, line * 0.4);
  #ifdef FLOATING
  col = mix(col, raft.rgb * daylight, still);
  alpha = max(alpha, still);
  #endif
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Water {
  mesh: Mesh;
  /** The tide's current rise over the level at rest. */
  readonly tide: number;
  update(time: number): void;
  /** The reflection of the scenery on (its size against the drawing's) or off (0). */
  setMirror(scale: number): void;
  dispose(): void;
}

export function createWater(o: {
  plan: ShrinePlan;
  night: Night;
  posts: Post[];
  floating: Floating | null;
  /** The moonlight and the sky's light (the scene's). */
  moon: Vector3;
  sky: Vector3;
  shine: { value: number };
}): Water {
  const { plan, night } = o;
  const { stage } = plan;
  const cx = (stage.x0 + stage.x1) / 2;
  const size = 90;
  const geometry = new PlaneGeometry(size, size);
  geometry.rotateX(-Math.PI / 2);
  // Around the stage, where the camera sees the bay.
  const extent = new Vector4(stage.x0 - 8.5, stage.z0 - 7, stage.x1 + 8.5, stage.z1 + 3);
  const slopes = slopeMap();
  const shore = shoreMap(plan, o.posts, extent);
  const uniforms = {
    ...night.uniforms,
    ...skyUniforms(),
    uMoonShine: o.shine,
    uSlopes: { value: slopes },
    uShore: { value: shore },
    uShoreAt: { value: new Vector4(extent.x, extent.y, 1 / (extent.z - extent.x), 1 / (extent.w - extent.y)) },
    uDeep: { value: new Color(DEEP) },
    uShallow: { value: new Color("#1f4a50") },
    uMoonLight: { value: o.moon },
    uSkyLight: { value: o.sky },
    uChop: { value: 0.24 },
    uFloating: { value: o.floating?.map ?? null },
    uFloatingAt: { value: new Vector3(o.floating?.tile ?? 1, o.floating?.gather ?? 0, o.floating?.open ?? 0) },
    uReflect: { value: null as Texture | null },
    uReflectMatrix: { value: new Matrix4() },
  };
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
uniform float uUnit;
varying vec3 vPlace;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPlace = world.xyz * uUnit;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
    fragmentShader: FRAGMENT,
    uniforms,
    defines: o.floating ? { FLOATING: "" } : {},
    transparent: true,
    // Without depth: the koi, drawn after it, show through (the deck and the land still hide them).
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.set(cx, plan.level, (stage.z0 + stage.z1) / 2 - 10);
  // The first of the transparent things.
  mesh.renderOrder = -1;
  let tide = 0;
  const planar = planarReflection(mesh, () => (plan.level + tide) * plan.unit, { bare: true });
  uniforms.uReflectMatrix.value = planar.matrix;
  return {
    mesh,
    get tide() {
      return tide;
    },
    update(time: number) {
      tide = tideAt(time);
      mesh.position.y = plan.level + tide;
    },
    setMirror(scale: number) {
      const on = scale > 0;
      if (!!planar.texture !== on) {
        if (on) material.defines.PLANAR = "";
        else delete material.defines.PLANAR;
        material.needsUpdate = true;
      }
      planar.set(on, scale);
      uniforms.uReflect.value = planar.texture;
    },
    dispose() {
      planar.dispose();
      geometry.dispose();
      material.dispose();
      slopes.dispose();
      shore.dispose();
    },
  };
}

/** Puts a diorama object (and its children) in the planar reflection. */
export function reflected(o: Object3D): void {
  o.traverse((c) => c.layers.enable(REFLECT));
}
