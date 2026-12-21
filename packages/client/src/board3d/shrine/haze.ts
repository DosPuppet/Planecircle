/**
 * The shrine's image (PLAN-Z), in place of the plain post-processing: the scene drawn with its depth; the mist marched
 * through at half resolution; a wide bloom; the tone mapping, the grade and the vignette in one last pass.
 *
 * The mist is a volume, not a picture laid over the scene: a bank on the bay, thick at the water and thinning upwards,
 * spilling over the stage's edge as a thin veil (the cards stay clear); it drifts and rolls (a cube of noise), takes the
 * moonlight that the clouds and the boughs let through (shafts) and glows around each lamp (the light scattered along the
 * view, solved exactly: no steps to see). It stops at what stands in it. Every noise comes from a texture (`noise.ts`):
 * the same mist with every graphics driver.
 */
import {
  DepthTexture,
  type DirectionalLight,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  type PerspectiveCamera,
  type PointLight,
  RedFormat,
  type Scene,
  ShaderMaterial,
  type Texture,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import type { BoardPost } from "../post";
import type { Quality } from "../quality";
import { eachLamp, HALO } from "./lamps";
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

const QUAD = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/**
 * One of sixteen starts, a different one for each pixel of a 4 x 4 square. `mistSmooth` averages them; its taps fall
 * between texels and count one row, one column in two more than the others: each of these holds the same sum, so nothing
 * of the pattern is left.
 */
const ORDER = /* glsl */ `
const int ORDERS[16] = int[16](0, 8, 9, 1, 12, 4, 5, 13, 14, 6, 7, 15, 2, 10, 11, 3);
float orderHere() {
  ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
  return (float(ORDERS[cell.y * 4 + cell.x]) + 0.5) / 16.0;
}`;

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

/**
 * How much of the sky each place sees around it (1: all of it), from the depths near it: eaves, crowns, the feet of what
 * stands sit in their own shade. At half resolution, the taps on a spiral turned from pixel to pixel.
 */
const SHADE = /* glsl */ `
uniform sampler2D tDepth;
/** Half the view's width and height, one unit ahead; the camera's near and far; what the radius is on the screen there. */
uniform vec2 uSpan;
uniform vec2 uNearFar;
uniform float uRadius;
/** Height over the water of a point seen (the view's axes, in the world's units). */
uniform vec4 uOver;
${ORDER}
/** What stands at a texel, in the viewer's axes. Whole texels only: between two of them, the reading would jump. */
vec3 seenAt(ivec2 at, vec2 size) {
  float z = uNearFar.x * uNearFar.y / (uNearFar.y - texelFetch(tDepth, at, 0).r * (uNearFar.y - uNearFar.x));
  return vec3(((vec2(at) + 0.5) / size * 2.0 - 1.0) * uSpan, -1.0) * z;
}
void main() {
  ivec2 edge = textureSize(tDepth, 0) - 1;
  vec2 size = vec2(edge + 1);
  ivec2 at = min(ivec2(gl_FragCoord.xy) * 2, edge);
  vec3 p = seenAt(at, size);
  // The water is not in the depth: what lies under it has no shade of its own.
  if (dot(uOver, vec4(p, 1.0)) < 0.0) {
    gl_FragColor = vec4(1.0);
    return;
  }
  // The slope there: from the nearer neighbor on each axis (no seam at an edge).
  vec3 l = p - seenAt(max(at - ivec2(1, 0), ivec2(0)), size);
  vec3 r = seenAt(min(at + ivec2(1, 0), edge), size) - p;
  vec3 b = p - seenAt(max(at - ivec2(0, 1), ivec2(0)), size);
  vec3 t = seenAt(min(at + ivec2(0, 1), edge), size) - p;
  bool left = at.x == edge.x || (at.x > 0 && dot(l, l) < dot(r, r));
  bool below = at.y == edge.y || (at.y > 0 && dot(b, b) < dot(t, t));
  vec3 n = normalize(cross(left ? l : r, below ? b : t));
  float reach = uRadius / uSpan.y / -p.z * 0.5 * size.y;
  float turn = orderHere() * 6.2832;
  float hidden = 0.0;
  float r2 = uRadius * uRadius;
  for (int i = 0; i < TAPS; i++) {
    float a = turn + float(i) * 2.4;
    vec2 off = vec2(cos(a), sin(a)) * reach * sqrt((float(i) + 0.5) / float(TAPS));
    vec3 v = seenAt(clamp(at + ivec2(off), ivec2(0), edge), size) - p;
    float d2 = dot(v, v);
    hidden += max(0.0, dot(v, n) - 0.03 * uRadius) / (d2 + 0.02 * r2) * max(0.0, 1.0 - d2 / r2);
  }
  gl_FragColor = vec4(1.0 / (1.0 + STRENGTH * uRadius * hidden / float(TAPS)));
}`;

/**
 * The mist brought back to the picture's size: four taps that cover the sixteen starts of the marching (no grain left),
 * each counted by how near its depth is to the pixel's (a leaf keeps its own mist, not the water's behind it).
 */
const SMOOTH = /* glsl */ `
float depthAt(vec2 uv) {
  return uNearFar.x * uNearFar.y / (uNearFar.y - texture2D(tDepth, uv).r * (uNearFar.y - uNearFar.x));
}
/** The mist there; shade: how much of the sky that place sees. */
vec4 mistSmooth(vec2 uv, out float shade) {
  float here = depthAt(uv);
  vec4 sum = vec4(0.0);
  float weight = 0.0;
  shade = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 at = uv + vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0) * uMistTexel;
    float w = 1.0 / (0.25 + abs(depthAt(at) - here));
    sum += texture2D(tMist, at) * w;
    #ifdef SHADED
    shade += texture2D(tShade, at).r * w;
    #endif
    weight += w;
  }
  #ifdef SHADED
  shade /= weight;
  #else
  shade = 1.0;
  #endif
  return sum / weight;
}`;

const BRIGHT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tMist;
uniform vec2 uTexel;
uniform float uThreshold;
void main() {
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  vec4 mist = texture2D(tMist, vUv);
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0) * uTexel;
    vec3 c = clamp(texture2D(tScene, vUv + o).rgb, vec3(0.0), vec3(24.0)) * mist.a + mist.rgb;
    // A lone bright pixel counts less (no sparkle in the bloom).
    float w = 1.0 / (1.0 + max(c.r, max(c.g, c.b)));
    sum += c * w;
    weight += w;
  }
  vec3 c = sum / weight;
  float l = max(c.r, max(c.g, c.b));
  float knee = clamp(l - uThreshold + 0.35, 0.0, 0.7);
  gl_FragColor = vec4(c * max(l - uThreshold, knee * knee / 1.4) / max(l, 1e-4), 1.0);
}`;

const DOWN = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tFrom;
uniform vec2 uTexel;
void main() {
  vec3 c = texture2D(tFrom, vUv).rgb * 4.0;
  c += texture2D(tFrom, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  c += texture2D(tFrom, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture2D(tFrom, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  c += texture2D(tFrom, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

const UP = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tFrom;
uniform sampler2D tSame;
uniform vec2 uTexel;
uniform float uSpread;
void main() {
  vec3 c = vec3(0.0);
  c += texture2D(tFrom, vUv + uTexel * vec2(-1.0, 0.0)).rgb * 2.0;
  c += texture2D(tFrom, vUv + uTexel * vec2(1.0, 0.0)).rgb * 2.0;
  c += texture2D(tFrom, vUv + uTexel * vec2(0.0, -1.0)).rgb * 2.0;
  c += texture2D(tFrom, vUv + uTexel * vec2(0.0, 1.0)).rgb * 2.0;
  c += texture2D(tFrom, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
  c += texture2D(tFrom, vUv + uTexel * vec2(0.5, -0.5)).rgb;
  c += texture2D(tFrom, vUv + uTexel * vec2(-0.5, 0.5)).rgb;
  c += texture2D(tFrom, vUv + uTexel * vec2(0.5, 0.5)).rgb;
  gl_FragColor = vec4(mix(texture2D(tSame, vUv).rgb, c / 12.0, uSpread), 1.0);
}`;

const OUTPUT = /* glsl */ `
#include <tonemapping_pars_fragment>
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tMist;
uniform sampler2D tBloom;
uniform sampler2D tDepth;
uniform sampler2D tShade;
uniform vec2 uNearFar;
uniform vec2 uMistTexel;
uniform float uBloom;
uniform vec3 uShadows;
uniform vec3 uLights;
uniform float uSaturation;
uniform float uVignette;
${SMOOTH}
void main() {
  float shade;
  vec4 mist = mistSmooth(vUv, shade);
  vec3 c = texture2D(tScene, vUv).rgb;
  // What gives light keeps it.
  c *= mix(shade, 1.0, smoothstep(1.0, 3.0, max(c.r, c.g)));
  c = c * mist.a + mist.rgb + texture2D(tBloom, vUv).rgb * uBloom;
  vec2 v = vUv - 0.5;
  c *= 1.0 - uVignette * smoothstep(0.1, 0.62, dot(v, v));
  c = ACESFilmicToneMapping(c);
  // The grade: the shadows towards the night's blue, the lights towards the lanterns' gold.
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSaturation);
  c *= mix(uShadows, uLights, smoothstep(0.02, 0.5, l));
  c = sRGBTransferOETF(vec4(clamp(c, 0.0, 1.0), 1.0)).rgb;
  // A grain under one step of color: no bands in the dark.
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
}`;

const MIPS = 6;
/** How far around a place its own shade is looked for (diorama units). */
const SHADE_REACH = 0.55;

export class ShrinePost implements BoardPost {
  private scene: WebGLRenderTarget;
  private mist: WebGLRenderTarget;
  /** The sky each place sees (only at the highest quality). */
  private shade: WebGLRenderTarget | null = null;
  private shading: ShaderMaterial | null = null;
  private bloom: WebGLRenderTarget[];
  private glow: WebGLRenderTarget[];
  private quad = new FullScreenQuad();
  private marching: ShaderMaterial;
  private bright: ShaderMaterial;
  private down: ShaderMaterial;
  private up: ShaderMaterial;
  private output: ShaderMaterial;
  private viewProjection = new Matrix4();
  private toPlace = new Matrix4();
  private toWorld = new Matrix4();

  constructor(
    private renderer: WebGLRenderer,
    private world: Scene,
    private camera: PerspectiveCamera,
    private night: Night,
    volume: Texture,
    look: HazeLook,
    place: HazePlace,
    private lights: HazeLights,
    quality: Quality,
    samples: number,
  ) {
    const size = renderer.getDrawingBufferSize(new Vector2());
    this.scene = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples });
    this.scene.depthTexture = new DepthTexture(size.x, size.y, UnsignedIntType);
    const plain = () =>
      new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.mist = plain();
    this.bloom = Array.from({ length: MIPS }, plain);
    this.glow = Array.from({ length: MIPS - 1 }, plain);
    const pass = (fragmentShader: string, uniforms: ShaderMaterial["uniforms"], defines: Record<string, number | string> = {}) =>
      new ShaderMaterial({
        vertexShader: QUAD,
        fragmentShader,
        uniforms,
        defines,
        depthTest: false,
        depthWrite: false,
        // The last pass maps the tones itself, before its grade.
        toneMapped: false,
      });
    this.marching = pass(
      MIST,
      {
        ...night.uniforms,
        tDepth: { value: this.scene.depthTexture },
        uVolume: { value: volume },
        uUnproject: { value: new Matrix4() },
        uEye: { value: new Vector3() },
        uStage: { value: place.stage },
        uDeck: { value: place.deck },
        uMoonLight: { value: look.moon },
        uSkyLight: { value: look.sky },
        uBank: { value: look.bank },
        uVeil: { value: look.veil },
        uGlow: { value: look.glow },
        uMoonMap: { value: null },
        uMoonMatrix: { value: new Matrix4() },
        uFireMap: { value: null },
        uFireAt: { value: new Vector3() },
        uFireLight: { value: look.fire },
        uFireRange: { value: new Vector2(1, 100) },
      },
      quality === "high" ? { STEPS: 16, SHAFTS: 1 } : { STEPS: 8 },
    );
    this.bright = pass(BRIGHT, {
      tScene: { value: this.scene.texture },
      tMist: { value: this.mist.texture },
      uTexel: { value: new Vector2() },
      uThreshold: { value: 0.75 },
    });
    this.down = pass(DOWN, { tFrom: { value: null }, uTexel: { value: new Vector2() } });
    this.up = pass(UP, {
      tFrom: { value: null },
      tSame: { value: null },
      uTexel: { value: new Vector2() },
      uSpread: { value: 0.62 },
    });
    if (quality === "high") {
      this.shade = new WebGLRenderTarget(1, 1, {
        format: RedFormat,
        depthBuffer: false,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
      });
      this.shading = pass(
        SHADE,
        {
          tDepth: { value: this.scene.depthTexture },
          uSpan: { value: new Vector2() },
          uNearFar: { value: new Vector2() },
          uRadius: { value: 1 },
          uOver: { value: new Vector4() },
        },
        { TAPS: 12, STRENGTH: "9.0" },
      );
    }
    this.output = pass(
      OUTPUT,
      {
        tScene: { value: this.scene.texture },
        tMist: { value: this.mist.texture },
        tBloom: { value: (this.glow[0] as WebGLRenderTarget).texture },
        tDepth: { value: this.scene.depthTexture },
        uNearFar: { value: new Vector2(camera.near, camera.far) },
        uMistTexel: { value: new Vector2() },
        uBloom: { value: 0.34 },
        uShadows: { value: new Vector3(0.86, 0.98, 1.16) },
        uLights: { value: new Vector3(1.05, 1.0, 0.93) },
        uSaturation: { value: 1.12 },
        uVignette: { value: 0.4 },
        toneMappingExposure: { value: 1 },
        tShade: { value: this.shade?.texture ?? null },
      },
      this.shade ? { SHADED: 1 } : {},
    );
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    const w = Math.max(1, Math.floor(width * pixelRatio));
    const h = Math.max(1, Math.floor(height * pixelRatio));
    this.scene.setSize(w, h);
    let mw = Math.max(1, Math.round(w / 2));
    let mh = Math.max(1, Math.round(h / 2));
    this.mist.setSize(mw, mh);
    this.shade?.setSize(mw, mh);
    (this.output.uniforms.uMistTexel as { value: Vector2 }).value.set(1 / mw, 1 / mh);
    (this.bright.uniforms.uTexel as { value: Vector2 }).value.set(1 / w, 1 / h);
    for (let i = 0; i < MIPS; i++) {
      (this.bloom[i] as WebGLRenderTarget).setSize(mw, mh);
      this.glow[i]?.setSize(mw, mh);
      mw = Math.max(1, Math.round(mw / 2));
      mh = Math.max(1, Math.round(mh / 2));
    }
  }

  private pass(material: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  render(): void {
    const { renderer, camera } = this;
    renderer.setRenderTarget(this.scene);
    renderer.render(this.world, camera);
    // From the screen back to the diorama's places.
    const unit = this.night.uniforms.uUnit.value;
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    this.toPlace.makeScale(unit, unit, unit).multiply(this.viewProjection);
    (this.marching.uniforms.uUnproject as { value: Matrix4 }).value.copy(this.toPlace);
    (this.marching.uniforms.uEye as { value: Vector3 }).value.setFromMatrixPosition(camera.matrixWorld).multiplyScalar(unit);
    if (this.shading) {
      const u = this.shading.uniforms as {
        uSpan: { value: Vector2 };
        uNearFar: { value: Vector2 };
        uRadius: { value: number };
        uOver: { value: Vector4 };
      };
      const projection = camera.projectionMatrix.elements;
      u.uSpan.value.set(1 / (projection[0] as number), 1 / (projection[5] as number));
      u.uNearFar.value.set(camera.near, camera.far);
      u.uRadius.value = SHADE_REACH / unit;
      // A point's height over the water: the camera's axes read along the sky's up.
      const m = camera.matrixWorld.elements;
      u.uOver.value.set(
        m[1] as number,
        m[5] as number,
        m[9] as number,
        (m[13] as number) - this.night.uniforms.uWaterY.value / unit,
      );
      this.pass(this.shading, this.shade);
    }
    if (this.marching.defines.SHAFTS) this.aimShafts(unit);
    this.pass(this.marching, this.mist);
    this.pass(this.bright, this.bloom[0] as WebGLRenderTarget);
    const texel = (m: ShaderMaterial, from: WebGLRenderTarget) => {
      (m.uniforms.tFrom as { value: Texture }).value = from.texture;
      (m.uniforms.uTexel as { value: Vector2 }).value.set(1 / from.width, 1 / from.height);
    };
    for (let i = 1; i < MIPS; i++) {
      texel(this.down, this.bloom[i - 1] as WebGLRenderTarget);
      this.pass(this.down, this.bloom[i] as WebGLRenderTarget);
    }
    for (let i = MIPS - 2; i >= 0; i--) {
      texel(this.up, (i === MIPS - 2 ? this.bloom[i + 1] : this.glow[i + 1]) as WebGLRenderTarget);
      (this.up.uniforms.tSame as { value: Texture }).value = (this.bloom[i] as WebGLRenderTarget).texture;
      this.pass(this.up, this.glow[i] as WebGLRenderTarget);
    }
    (this.output.uniforms.uNearFar as { value: Vector2 }).value.set(camera.near, camera.far);
    (this.output.uniforms.toneMappingExposure as { value: number }).value = renderer.toneMappingExposure;
    this.pass(this.output, null);
  }

  /** The shadow maps the scene has just drawn, read from the diorama's places. */
  private aimShafts(unit: number): void {
    const { key, fire } = this.lights;
    const u = this.marching.uniforms as Record<string, { value: unknown }>;
    const set = (name: string, value: unknown) => {
      (u[name] as { value: unknown }).value = value;
    };
    set("uMoonMap", key.shadow.map?.depthTexture ?? null);
    (u.uMoonMatrix as { value: Matrix4 }).value
      .copy(key.shadow.matrix)
      .multiply(this.toWorld.makeScale(1 / unit, 1 / unit, 1 / unit));
    set("uFireMap", fire.shadow.map?.depthTexture ?? null);
    (u.uFireAt as { value: Vector3 }).value.copy(fire.position).multiplyScalar(unit);
    (u.uFireRange as { value: Vector2 }).value.set(fire.shadow.camera.near * unit, fire.shadow.camera.far * unit);
  }

  dispose(): void {
    this.scene.depthTexture?.dispose();
    for (const t of [this.scene, this.mist, ...this.bloom, ...this.glow]) t.dispose();
    this.shade?.dispose();
    this.shading?.dispose();
    for (const m of [this.marching, this.bright, this.down, this.up, this.output]) m.dispose();
    this.quad.dispose();
  }
}
