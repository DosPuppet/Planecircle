/**
 * The image of a diorama that has air (PLAN-Z), in place of the plain post-processing: the scene drawn with its depth; its
 * mist or its smog marched through at half resolution (the diorama's own shader); the shade where things meet; a wide
 * bloom; the tone mapping, the grade and the vignette in one last pass.
 */
import {
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  type PerspectiveCamera,
  RedFormat,
  RGBFormat,
  type Scene,
  ShaderMaterial,
  type Texture,
  UnsignedInt101111Type,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { WAVES, type Wave } from "../fx/lens";
import type { BoardPost } from "../post";

const QUAD = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/**
 * One of sixteen starts for a marching, a different one for each pixel of a 4 x 4 square. `mistSmooth` averages them; its taps fall
 * between texels and count one row, one column in two more than the others: each of these holds the same sum, so nothing
 * of the pattern is left.
 */
export const ORDER = /* glsl */ `
const int ORDERS[16] = int[16](0, 8, 9, 1, 12, 4, 5, 13, 14, 6, 7, 15, 2, 10, 11, 3);
float orderHere() {
  ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
  return (float(ORDERS[cell.y * 4 + cell.x]) + 0.5) / 16.0;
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
/** Height over the floor of a point seen (the view's axes, in the world's units). */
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
  // What lies under the floor (the shrine's water is not in the depth) has no shade of its own.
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
/** The waves of a hard blow: center, radius, strength (shares of the picture's height). */
uniform vec4 uWaves[${WAVES}];
uniform float uAspect;
${SMOOTH}
void main() {
  float shade;
  vec2 at = vUv;
  float split = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    if (uWaves[i].w <= 0.0) continue;
    vec2 d = (vUv - uWaves[i].xy) * vec2(uAspect, 1.0);
    float r = max(length(d), 1e-4);
    float k = (r - uWaves[i].z) / 0.055;
    float push = exp(-k * k) * uWaves[i].w;
    at -= d / r * push * vec2(1.0 / uAspect, 1.0);
    split += push;
  }
  vec4 mist = mistSmooth(at, shade);
  vec3 c = texture2D(tScene, at).rgb;
  // The crest of a wave parts the colors, as glass does.
  if (split > 0.0) {
    vec2 part = normalize(at - vUv + 1e-6) * split * 0.25;
    c.r = texture2D(tScene, at + part).r;
    c.b = texture2D(tScene, at - part).b;
  }
  // What gives light keeps it.
  c *= mix(shade, 1.0, smoothstep(1.0, 3.0, max(c.r, c.g)));
  c = c * mist.a + mist.rgb + texture2D(tBloom, at).rgb * uBloom;
  vec2 v = vUv - 0.5;
  c *= 1.0 - uVignette * smoothstep(0.1, 0.62, dot(v, v));
  c = ACESFilmicToneMapping(c);
  // The grade: the shadows towards one tint, the lights towards another (the shrine: the night's blue, the lanterns' gold).
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSaturation);
  c *= mix(uShadows, uLights, smoothstep(0.02, 0.5, l));
  c = sRGBTransferOETF(vec4(clamp(c, 0.0, 1.0), 1.0)).rgb;
  // A grain under one step of color: no bands in the dark.
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
}`;

const MIPS = 6;

/**
 * Light alone, no alpha: 32 bits a pixel in place of a half float's 64. Multisampled, the scene's target is most of what a
 * frame moves in memory: a chip that shares the computer's (the AMD Radeon 780M) saves an eighth to a quarter of a frame.
 */
const LIGHT = { format: RGBFormat, type: UnsignedInt101111Type } as const;

export interface AirImage {
  renderer: WebGLRenderer;
  world: Scene;
  camera: PerspectiveCamera;
  /** Diorama units per world unit. */
  unit: { value: number };
  samples: number;
  /**
   * The air: a fragment shader that gives, for each pixel, the light it adds (rgb) and the share of the scene it lets
   * through (a). It receives `vUv`, `tDepth`, `uUnproject` (from the screen to the diorama's places) and `uEye`.
   */
  air: {
    fragment: string;
    uniforms: ShaderMaterial["uniforms"];
    defines: Record<string, number | string>;
    /** Called before each marching (the shadow maps the scene has just drawn). */
    aim?(unit: number): void;
  };
  /**
   * The shade where things meet: how far around it is looked for (diorama units), its taps, its strength, the height
   * under which nothing has any; null: none.
   */
  shade: { reach: number; taps: number; strength: string; floor(): number } | null;
  bloom: { threshold: number; strength: number; spread: number };
  grade: { shadows: Vector3; lights: Vector3; saturation: number; vignette: number };
}

export class ImageWithAir implements BoardPost {
  private scene: WebGLRenderTarget;
  private mist: WebGLRenderTarget;
  /** The sky each place sees. */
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

  constructor(private o: AirImage) {
    const { renderer, camera, samples } = o;
    const size = renderer.getDrawingBufferSize(new Vector2());
    this.scene = new WebGLRenderTarget(size.x, size.y, { ...LIGHT, samples });
    this.scene.depthTexture = new DepthTexture(size.x, size.y, UnsignedIntType);
    const plain = () =>
      new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.mist = plain();
    const light = () =>
      new WebGLRenderTarget(1, 1, { ...LIGHT, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.bloom = Array.from({ length: MIPS }, light);
    this.glow = Array.from({ length: MIPS - 1 }, light);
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
      o.air.fragment,
      {
        ...o.air.uniforms,
        tDepth: { value: this.scene.depthTexture },
        uUnproject: { value: new Matrix4() },
        uEye: { value: new Vector3() },
      },
      o.air.defines,
    );
    this.bright = pass(BRIGHT, {
      tScene: { value: this.scene.texture },
      tMist: { value: this.mist.texture },
      uTexel: { value: new Vector2() },
      uThreshold: { value: o.bloom.threshold },
    });
    this.down = pass(DOWN, { tFrom: { value: null }, uTexel: { value: new Vector2() } });
    this.up = pass(UP, {
      tFrom: { value: null },
      tSame: { value: null },
      uTexel: { value: new Vector2() },
      uSpread: { value: o.bloom.spread },
    });
    if (o.shade) {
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
        { TAPS: o.shade.taps, STRENGTH: o.shade.strength },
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
        uBloom: { value: o.bloom.strength },
        uShadows: { value: o.grade.shadows },
        uLights: { value: o.grade.lights },
        uSaturation: { value: o.grade.saturation },
        uVignette: { value: o.grade.vignette },
        toneMappingExposure: { value: 1 },
        tShade: { value: this.shade?.texture ?? null },
        uWaves: { value: Array.from({ length: WAVES }, () => new Vector4()) },
        uAspect: { value: 1 },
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

  bend(waves: readonly Wave[]): void {
    const { uWaves, uAspect } = this.output.uniforms as { uWaves: { value: Vector4[] }; uAspect: { value: number } };
    uAspect.value = this.scene.width / this.scene.height;
    uWaves.value.forEach((v, i) => {
      const w = waves[i];
      v.set(w?.x ?? 0, w?.y ?? 0, w?.radius ?? 0, w?.strength ?? 0);
    });
  }

  private pass(material: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.quad.material = material;
    this.o.renderer.setRenderTarget(to);
    this.quad.render(this.o.renderer);
  }

  render(): void {
    const { renderer, world, camera } = this.o;
    renderer.setRenderTarget(this.scene);
    renderer.render(world, camera);
    // From the screen back to the diorama's places.
    const unit = this.o.unit.value;
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    this.toPlace.makeScale(unit, unit, unit).multiply(this.viewProjection);
    (this.marching.uniforms.uUnproject as { value: Matrix4 }).value.copy(this.toPlace);
    (this.marching.uniforms.uEye as { value: Vector3 }).value.setFromMatrixPosition(camera.matrixWorld).multiplyScalar(unit);
    if (this.shading && this.o.shade) {
      const u = this.shading.uniforms as {
        uSpan: { value: Vector2 };
        uNearFar: { value: Vector2 };
        uRadius: { value: number };
        uOver: { value: Vector4 };
      };
      const projection = camera.projectionMatrix.elements;
      u.uSpan.value.set(1 / (projection[0] as number), 1 / (projection[5] as number));
      u.uNearFar.value.set(camera.near, camera.far);
      u.uRadius.value = this.o.shade.reach / unit;
      // A point's height over the floor: the camera's axes read along the sky's up.
      const m = camera.matrixWorld.elements;
      u.uOver.value.set(m[1] as number, m[5] as number, m[9] as number, (m[13] as number) - this.o.shade.floor() / unit);
      this.pass(this.shading, this.shade);
    }
    this.o.air.aim?.(unit);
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

  dispose(): void {
    this.scene.depthTexture?.dispose();
    for (const t of [this.scene, this.mist, ...this.bloom, ...this.glow]) t.dispose();
    this.shade?.dispose();
    this.shading?.dispose();
    for (const m of [this.marching, this.bright, this.down, this.up, this.output]) m.dispose();
    this.quad.dispose();
  }
}
