/**
 * The marks the 3D board's effects leave on the table (PLAN-AC): a circle of runes that writes itself, a shock wave, a pool
 * of light, cracks that glow and cool, ripples, vines, a pool of shadow, rays, cells of light, a wave that crosses a
 * battlefield. Flat instances just above the mats and under the cards, all of one material: one program, compiled once
 * behind the loading screen, whatever is played.
 */
import {
  type Color,
  CustomBlending,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  type Texture,
} from "three";
import type { Point } from "./sprites";

/** At most this many at once (the oldest give way). */
const MAX = 32;

export const MARKS = {
  circle: 0,
  shock: 1,
  pool: 2,
  scorch: 3,
  ripple: 4,
  growth: 5,
  shade: 6,
  rays: 7,
  wave: 8,
  cells: 9,
} as const;
export type MarkKind = keyof typeof MARKS;

export interface Mark {
  kind: MarkKind;
  at: Point;
  /** Half its width (world units), and half its depth when it is not round. */
  size: number;
  depth?: number;
  /** Seconds. */
  life: number;
  colors: readonly [Color, Color];
  strength?: number;
  /** How much of the table it hides where it is dark (0: light only). */
  cover?: number;
  /** Which way it turns, and its own chance (0 to 1). */
  spin?: number;
  seed?: number;
  /** Seconds before it starts. */
  delay?: number;
}

const VERTEX = /* glsl */ `
attribute vec4 aPlace;  // where, when
attribute vec4 aSpan;   // half width, half depth, life, strength
attribute vec4 aKind;   // kind, seed, spin, cover
attribute vec3 aFirst;
attribute vec3 aSecond;
uniform float uNow;
uniform float uUnit;
varying vec2 vAt;
varying vec4 vTime;     // share of its life, age, strength, seed
varying vec3 vFirst;
varying vec3 vSecond;
flat varying ivec2 vKind;
varying vec2 vSpin;
void main() {
  float age = uNow - aPlace.w;
  float t = age / aSpan.z;
  vAt = position.xz * 2.0;
  vTime = vec4(t, age, aSpan.w, aKind.y);
  vFirst = aFirst;
  vSecond = aSecond;
  vKind = ivec2(int(aKind.x + 0.5), int(aKind.y * 15.99));
  vSpin = aKind.zw;
  if (t < 0.0 || t >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(vec3(aPlace.x + vAt.x * aSpan.x, 0.0, aPlace.z + vAt.y * aSpan.y) * uUnit + vec3(0.0, aPlace.y, 0.0), 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uRunes;
uniform sampler2D uNoise;
uniform float uGain;
varying vec2 vAt;
varying vec4 vTime;
varying vec3 vFirst;
varying vec3 vSecond;
flat varying ivec2 vKind;
varying vec2 vSpin;
const float TAU = 6.2831853;
vec2 turn(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}
float cellOf(vec2 p, int row) {
  vec2 q = p * 0.5 + 0.5;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return 0.0;
  int column = (vKind.y + row * 3) & 3;
  return texture2D(uRunes, (vec2(float(column), float(row)) + q * 0.996 + 0.002) / vec2(4.0, 2.0)).r;
}
void main() {
  float t = vTime.x, age = vTime.y, seed = vTime.w;
  float r = length(vAt);
  float a = atan(vAt.y, vAt.x);
  // Around the center: a direction, never the angle (it breaks behind).
  vec2 way = r > 1e-4 ? vAt / r : vec2(1.0, 0.0);
  vec3 light = vec3(0.0);
  float cover = 0.0;
  int kind = vKind.x;
  if (kind == ${MARKS.circle}) {
    // It writes itself all around, turns, then goes out from its heart.
    float open = 1.0 - pow(1.0 - min(1.0, t / 0.2), 3.0);
    vec2 p = vAt / mix(0.6, 1.0, open);
    float write = fract((a / TAU + 0.5) * vSpin.x + seed);
    float pen = min(1.0, t / 0.24) * 1.08;
    float written = smoothstep(0.0, 0.05, pen - write);
    float tip = exp(-abs(pen - write) * 26.0) * step(t, 0.26);
    float ring = cellOf(turn(p, vSpin.x * age * 0.45), 0);
    float inner = cellOf(turn(p, -vSpin.x * age * 0.8) / 0.7, 1) * smoothstep(0.1, 0.3, t);
    float n = texture2D(uNoise, p * 0.35 + vec2(age * 0.11, seed)).r;
    float out1 = 1.0 - smoothstep(0.62, 1.0, t + (0.5 - n) * 0.3);
    float beat = 0.8 + 0.35 * sin(age * 9.0 - r * 5.0);
    light = (vFirst * ring * (written * 1.5 + tip * 5.0) + mix(vSecond, vFirst, 0.4) * inner * 1.25 * beat) * out1;
    light += vSecond * (0.32 * exp(-r * r * 3.2) + 0.45 * exp(-pow((r - 0.86) * 9.0, 2.0))) * smoothstep(0.03, 0.26, t) * (0.4 + n) * out1;
  } else if (kind == ${MARKS.shock}) {
    // A front that runs out, thin and bright, its wake behind it, torn by a noise.
    float front = 1.0 - pow(1.0 - t, 2.6);
    float n = texture2D(uNoise, way * 0.32 + seed).g;
    float d = front * (0.86 + 0.14 * n) - r;
    float edge = d < 0.0 ? exp(d * 60.0) : exp(-d * mix(26.0, 9.0, t));
    float wake = d < 0.0 ? 0.0 : exp(-d * 5.0) * texture2D(uNoise, way * r * 0.6 + way * -age * 0.5 + seed).r;
    float left = pow(1.0 - t, 1.6);
    light = (vFirst * edge * 2.4 + vSecond * wake * 1.3) * left * smoothstep(1.0, 0.92, r);
  } else if (kind == ${MARKS.pool}) {
    float in1 = smoothstep(0.0, 0.12, t) * pow(1.0 - t, 1.5);
    float s = max(0.0, 1.0 - r);
    light = mix(vSecond, vFirst, s * s) * s * s * in1;
  } else if (kind == ${MARKS.scorch}) {
    // Burnt, cracked: the cracks glow and cool from the outside in.
    vec4 n = texture2D(uNoise, vAt * 0.42 + seed * 7.0);
    float crack = 1.0 - abs(texture2D(uNoise, vAt * 0.55 + seed * 3.0).g * 2.0 - 1.0);
    crack = smoothstep(0.86, 0.985, crack);
    float spread = min(1.0, t / 0.1);
    float body = 1.0 - smoothstep(0.35, 0.95, r / spread + (n.r - 0.5) * 0.7);
    float heat = max(0.0, 1.0 - t * 1.5 - r * 0.5 + (n.b - 0.5) * 0.4);
    light = mix(vSecond, vFirst, heat * heat) * crack * body * heat * 3.2 + vSecond * body * n.r * pow(max(0.0, 1.0 - t * 3.0), 2.0);
    cover = body * (0.4 + 0.5 * n.g) * (1.0 - smoothstep(0.5, 1.0, t));
  } else if (kind == ${MARKS.ripple}) {
    // Rings of water running out, light caught in between.
    float n = texture2D(uNoise, vAt * 0.4 + vec2(age * 0.16, seed)).r;
    float front = min(1.0, 1.15 * (1.0 - pow(1.0 - t, 2.0)));
    float inside = smoothstep(front, front - 0.25, r);
    float wave = pow(0.5 + 0.5 * sin((r + (n - 0.5) * 0.08) * 34.0 - age * 15.0), 6.0);
    float net = 1.0 - abs(texture2D(uNoise, vAt * 0.7 - age * 0.09 + seed).g * 2.0 - 1.0);
    float left = pow(1.0 - t, 1.3) * (1.0 - r);
    light = (vFirst * wave * 1.3 + vSecond * (0.35 + pow(net, 5.0) * 1.6)) * inside * left;
  } else if (kind == ${MARKS.growth}) {
    // Stems run out from the center, winding, leaves along them.
    float n = texture2D(uNoise, vAt * 0.5 + seed * 5.0).r - 0.5;
    float wind = n * 1.9 + sin(r * 8.0 + seed * 20.0) * 0.32;
    float stems = abs(sin((a + wind) * 4.5 + seed * 9.0)) * r;
    float front = 1.0 - pow(1.0 - min(1.0, t / 0.45), 2.4);
    float grown = smoothstep(front, front - 0.12, r + n * 0.1);
    float thin = mix(0.13, 0.03, r);
    float stem = smoothstep(thin, thin * 0.35, stems);
    float leaf = smoothstep(0.24, 0.12, stems) * smoothstep(0.56, 0.66, texture2D(uNoise, vAt * 1.5 + seed).b);
    float tip = exp(-abs(r - front) * 16.0) * step(t, 0.5);
    float left = (1.0 - smoothstep(0.6, 1.0, t + r * 0.15)) * smoothstep(1.0, 0.8, r);
    light = (vSecond * (stem * 1.1 + leaf * 0.9) + vFirst * (stem + leaf) * (tip * 2.6 + 0.25)) * grown * left;
    cover = (stem * 0.7 + leaf * 0.55) * grown * left;
  } else if (kind == ${MARKS.shade}) {
    // A dark that spreads and turns, its rim alight.
    vec2 q = turn(vAt, r * 2.6 - age * 1.5);
    float n = texture2D(uNoise, q * 0.42 + seed).r * 0.6 + texture2D(uNoise, q * 0.9 - age * 0.07).g * 0.4;
    float spread = 1.0 - pow(1.0 - min(1.0, t / 0.3), 3.0);
    float edge = r / max(spread, 0.05) + (n - 0.5) * 0.75;
    float left = 1.0 - smoothstep(0.5, 1.0, t);
    cover = (1.0 - smoothstep(0.55, 0.95, edge)) * left;
    light = (vSecond * exp(-pow((edge - 0.84) * 8.0, 2.0)) * 1.5 + vFirst * pow(n, 5.0) * 2.4 * cover) * left;
  } else if (kind == ${MARKS.rays}) {
    // Light from above, cut into rays that turn slowly.
    float n1 = texture2D(uNoise, turn(way, age * 0.22) * 0.21 + seed).r;
    float n2 = texture2D(uNoise, turn(way, -age * 0.31) * 0.33 + seed * 2.0).g;
    float ray = pow(smoothstep(0.28, 0.85, n1 * 0.6 + n2 * 0.55), 2.0);
    float in1 = smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.45, 1.0, t));
    float s = max(0.0, 1.0 - r);
    light = (vFirst * ray * s * 1.8 + vSecond * s * s * 0.65) * in1;
  } else if (kind == ${MARKS.wave}) {
    // A wave that crosses a battlefield: a bright crest, sparkles in its wake, its border lit as it passes.
    float n = texture2D(uNoise, vAt * vec2(0.9, 0.35) + seed).r;
    float x = vAt.x * vSpin.x - mix(-1.25, 1.35, t) + (n - 0.5) * 0.16;
    float crest = exp(-x * x * 130.0);
    float wake = x < 0.0 ? exp(x * 4.2) : 0.0;
    vec2 edge = abs(vAt);
    float border = smoothstep(0.93, 0.985, max(edge.x, edge.y)) * step(max(edge.x, edge.y), 0.998);
    float spark = smoothstep(0.72, 0.95, texture2D(uNoise, vAt * vec2(6.0, 2.6)).b);
    float left = sin(3.14159 * clamp(t, 0.0, 1.0));
    light = (vFirst * (crest * 0.5 + spark * wake * 0.55) + vSecond * wake * (0.1 + n * 0.14) + vFirst * border * (crest * 3.0 + wake)) * left;
  } else {
    // Cells that light one after the other as a front goes by, their edges like wires.
    vec2 p = vAt * 6.0;
    vec2 k = vec2(1.0, 1.7320508);
    vec2 h1 = mod(p, k) - k * 0.5, h2 = mod(p - k * 0.5, k) - k * 0.5;
    vec2 h = dot(h1, h1) < dot(h2, h2) ? h1 : h2;
    vec2 id = p - h;
    float d = 0.5 - max(abs(h.x), dot(abs(h), k * 0.5));
    float own = texelFetch(uNoise, ivec2(int(id.x * 2.0 + 64.5) & 127, int(id.y * 1.1547 + seed * 64.0 + 32.5) & 127), 0).a;
    float front = 1.0 - pow(1.0 - t, 2.2);
    float when = front * 1.25 - length(id) / 6.0;
    float lit = when > 0.0 ? exp(-when * (5.0 + own * 7.0)) : 0.0;
    float wire = smoothstep(0.09, 0.02, d);
    float left = (1.0 - t) * smoothstep(1.0, 0.75, r);
    light = (vFirst * wire * (lit * 2.2 + 0.12) + vSecond * lit * (0.25 + own * 0.6)) * left;
  }
  gl_FragColor = vec4(light * vTime.z * uGain, clamp(cover * vSpin.y, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const LISTS = [
  ["aPlace", 4],
  ["aSpan", 4],
  ["aKind", 4],
  ["aFirst", 3],
  ["aSecond", 3],
] as const;

export class Marks {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private next = 0;
  private until = new Float64Array(MAX);

  constructor(
    runes: Texture,
    noise: Texture,
    private now: { value: number },
    gain: { value: number },
    unit: { value: number },
  ) {
    const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute("position", plane.getAttribute("position"));
    for (const [name, size] of LISTS) {
      const a = new InstancedBufferAttribute(new Float32Array(MAX * size), size);
      a.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, a);
    }
    geometry.instanceCount = 0;
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uNow: now, uRunes: { value: runes }, uNoise: { value: noise }, uGain: gain, uUnit: unit },
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  put(m: Mark): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    const { geometry } = this.mesh;
    const born = this.now.value + (m.delay ?? 0);
    this.until[i] = born + m.life;
    const set = (name: string, ...v: number[]) => {
      const a = geometry.getAttribute(name) as InstancedBufferAttribute;
      a.array.set(v, i * a.itemSize);
      a.needsUpdate = true;
    };
    // Just above the mats, under the cards.
    set("aPlace", m.at.x, 0.0016, m.at.z, born);
    set("aSpan", m.size, m.depth ?? m.size, m.life, m.strength ?? 1);
    set("aKind", MARKS[m.kind], m.seed ?? Math.random(), m.spin ?? (Math.random() < 0.5 ? -1 : 1), m.cover ?? 0);
    set("aFirst", m.colors[0].r, m.colors[0].g, m.colors[0].b);
    set("aSecond", m.colors[1].r, m.colors[1].g, m.colors[1].b);
    geometry.instanceCount = Math.max(geometry.instanceCount, i + 1);
  }

  /** True while one shows. */
  step(): boolean {
    for (const until of this.until) if (until > this.now.value) return true;
    // (Forgotten for good: the clock goes back to 0 when nothing plays, and what is over would be to come.)
    this.until.fill(0);
    this.next = 0;
    this.mesh.geometry.instanceCount = 0;
    return false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
