/**
 * The trails of the 3D board's effects (PLAN-AC): a ball of fire and its tail, a lance of water, a tendril of shadow, a
 * beam, a vine, a bolt of lightning, threads of mana, pillars of light. Each is a ribbon along a curve, bent, twisted and
 * lit in its shader from the time since it was let go; one material for all, compiled once.
 */
import {
  BufferAttribute,
  type Color,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  type Texture,
} from "three";
import type { Point } from "./sprites";

const MAX = 64;
/** Steps along a ribbon. */
const STEPS = 28;

export const TRAILS = { fire: 0, water: 1, shadow: 2, light: 3, vine: 4, arc: 5, thread: 6, pillar: 7 } as const;
export type TrailKind = keyof typeof TRAILS;

export interface Trail {
  kind: TrailKind;
  from: Point;
  /** The curve's middle point (default: raised between the two ends by `lift`). */
  bend?: Point;
  lift?: number;
  to: Point;
  /** Seconds to get there, then to fade. */
  flight: number;
  fade: number;
  width: number;
  colors: readonly [Color, Color];
  strength?: number;
  cover?: number;
  /** Its length, as a share of the way (1 and more: the whole way at once, a beam). */
  length?: number;
  /** Twisted around the way at this distance (world units), `turns` times. */
  twist?: number;
  turns?: number;
  seed?: number;
  delay?: number;
}

/** The curve's middle point: halfway, raised. */
export function bendOf(o: Pick<Trail, "from" | "to" | "bend" | "lift">): Point {
  if (o.bend) return o.bend;
  const far = Math.hypot(o.to.x - o.from.x, o.to.z - o.from.z);
  return {
    x: (o.from.x + o.to.x) / 2,
    y: Math.max(o.from.y, o.to.y) + (o.lift ?? 0.35 * far),
    z: (o.from.z + o.to.z) / 2,
  };
}

/** Where the head of a trail is on its way, `u` of its flight done (as its shader places it). */
export function headOf(o: Pick<Trail, "from" | "to" | "bend" | "lift">, u: number): Point {
  const b = bendOf(o);
  const s = Math.min(1, Math.max(0, u)) ** 1.5;
  const k = 1 - s;
  const on = (p: number, q: number, r: number) => k * k * p + 2 * k * s * q + s * s * r;
  return { x: on(o.from.x, b.x, o.to.x), y: on(o.from.y, b.y, o.to.y), z: on(o.from.z, b.z, o.to.z) };
}

const VERTEX = /* glsl */ `
attribute vec4 aFrom;   // where from, when
attribute vec4 aBend;   // the curve's middle, seconds of flight
attribute vec4 aTo;     // where to, seconds to fade
attribute vec4 aShape;  // kind, width, length, seed
attribute vec4 aTwist;  // distance, turns, strength, cover
attribute vec3 aFirst;
attribute vec3 aSecond;
uniform float uNow;
uniform float uUnit;
uniform sampler2D uNoise;
varying vec3 vAt;       // along (0: tail, 1: head), across (-1 to 1), along the whole way
varying vec4 vTime;     // age, share of the fade, strength, seed
varying vec3 vFirst;
varying vec3 vSecond;
flat varying int vKind;
varying float vCover;
void main() {
  float age = uNow - aFrom.w;
  float flight = aBend.w, fade = aTo.w;
  float gone = clamp((age - flight) / fade, 0.0, 1.0);
  vKind = int(aShape.x + 0.5);
  vFirst = aFirst;
  vSecond = aSecond;
  vCover = aTwist.w;
  vTime = vec4(age, gone, aTwist.z, aShape.w);
  float along = position.x;
  if (age < 0.0 || age >= flight + fade) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAt = vec3(0.0);
    return;
  }
  float head = pow(clamp(age / max(flight, 1e-3), 0.0, 1.0), 1.5);
  float beam = step(1.0, aShape.z);
  // The tail catches up once the head has landed (a beam stays whole, and thins).
  float tail = mix(max(0.0, mix(head - aShape.z, 1.0, gone)), 0.0, beam);
  float s = mix(tail, head, along);
  vec3 b = aBend.xyz;
  vec3 p = (1.0 - s) * (1.0 - s) * aFrom.xyz + 2.0 * (1.0 - s) * s * b + s * s * aTo.xyz;
  vec3 d = 2.0 * (1.0 - s) * (b - aFrom.xyz) + 2.0 * s * (aTo.xyz - b);
  d = length(d) > 1e-4 ? normalize(d) : vec3(0.0, 1.0, 0.0);
  vec3 side = cross(d, vec3(0.0, 1.0, 0.0));
  side = length(side) > 0.05 ? normalize(side) : vec3(1.0, 0.0, 0.0);
  vec3 rise = cross(side, d);
  float held = sin(3.14159 * clamp(s, 0.0, 1.0));
  float ang = aShape.w * 6.2832 + s * aTwist.y * 6.2832 - age * 9.0;
  p += (side * cos(ang) + rise * sin(ang)) * aTwist.x * sqrt(held);
  if (vKind == ${TRAILS.arc}) {
    // Broken, and broken anew twenty-four times a second.
    int k = int(s * ${STEPS}.0 + 0.5), beat = int(age * 24.0) + int(aShape.w * 97.0);
    vec2 r = vec2(
      texelFetch(uNoise, ivec2((k * 7 + beat * 13) & 127, (beat * 29) & 127), 0).a,
      texelFetch(uNoise, ivec2((k * 11 + beat * 5) & 127, (beat * 17 + 64) & 127), 0).a) - 0.5;
    p += (side * r.x + rise * r.y) * 0.62 * held;
  } else {
    vec2 r = texture2D(uNoise, vec2(s * 0.7 - age * 0.5, aShape.w)).rg - 0.5;
    p += (side * r.x + rise * r.y) * aShape.y * 1.6 * held * (vKind == ${TRAILS.pillar} || vKind == ${TRAILS.light} ? 0.1 : 1.0);
  }
  vec3 across = cross(d, normalize(cameraPosition / uUnit - p));
  across = length(across) > 1e-3 ? normalize(across) : side;
  float wide = aShape.y;
  if (vKind == ${TRAILS.pillar}) wide *= (1.0 - 0.55 * gone) * smoothstep(0.0, 0.25, age / max(flight, 1e-3)) * mix(1.25, 0.8, s);
  else if (beam > 0.5) wide *= 1.0 - gone;
  else if (vKind == ${TRAILS.arc} || vKind == ${TRAILS.vine}) wide *= mix(0.45, 1.0, along);
  else wide *= mix(0.12, 1.0, pow(along, 0.8));
  p += across * position.y * wide;
  vAt = vec3(along, position.y, s);
  gl_Position = projectionMatrix * viewMatrix * vec4(p * uUnit, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform float uGain;
varying vec3 vAt;
varying vec4 vTime;
varying vec3 vFirst;
varying vec3 vSecond;
flat varying int vKind;
varying float vCover;
void main() {
  float u = vAt.x, side = abs(vAt.y), age = vTime.x, gone = vTime.y, seed = vTime.w;
  vec3 light = vec3(0.0);
  float cover = 0.0;
  float left = 1.0 - gone;
  // The round of the head, whatever the ribbon's width.
  float cap = smoothstep(1.0, 0.94, u + side * side * 0.05);
  if (vKind == ${TRAILS.fire}) {
    float n = texture2D(uNoise, vec2(vAt.z * 1.3 - age * 2.6, vAt.y * 0.24 + seed)).r;
    float m = texture2D(uNoise, vec2(vAt.z * 2.9 - age * 4.4, vAt.y * 0.5 - seed)).g;
    float body = u * 1.25 - side * 0.95 - (n * 0.55 + m * 0.45) * (1.3 - u) * 0.95 + 0.22;
    float f = smoothstep(0.0, 0.42, body);
    float core = smoothstep(0.42, 0.95, body);
    light = (vSecond * f * 1.7 + vFirst * core * 3.4) * cap;
    cover = f * 0.35;
  } else if (vKind == ${TRAILS.water}) {
    float n = texture2D(uNoise, vec2(vAt.z * 0.9 - age * 1.7, vAt.y * 0.35 + seed)).g;
    float rim = exp(-pow((side - 0.72) * 6.0, 2.0));
    float core = exp(-side * side * 14.0);
    float streak = smoothstep(0.52, 0.72, n);
    light = (vSecond * (rim * 0.9 + 0.4 * (1.0 - side)) + vFirst * (core * 1.3 + streak * rim * 1.8 + streak * 0.5)) * pow(u, 0.7) * cap;
    cover = (1.0 - side) * 0.35 * u;
  } else if (vKind == ${TRAILS.shadow}) {
    float n = texture2D(uNoise, vec2(vAt.z * 1.0 - age * 1.5, vAt.y * 0.3 + seed)).r;
    float body = smoothstep(0.0, 0.5, u * 1.2 - side - (n - 0.35) * 1.1 * (1.25 - u) + 0.1);
    float rim = body * (1.0 - body) * 4.0;
    light = (vSecond * rim * 1.1 + vFirst * pow(n, 4.0) * body * 2.2) * cap;
    cover = body * 0.92 * cap;
  } else if (vKind == ${TRAILS.light}) {
    float core = exp(-side * side * 30.0), halo = exp(-side * side * 4.5) - 0.011;
    float n = texture2D(uNoise, vec2(vAt.z * 1.4 - age * 2.2, seed)).r;
    light = (vFirst * core * 3.6 + vSecond * halo * (0.6 + n)) * pow(u, 1.2) * cap;
  } else if (vKind == ${TRAILS.vine}) {
    // A solid stem, lit from above, its young end alight.
    float body = smoothstep(1.0, 0.7, side);
    float n = texture2D(uNoise, vec2(vAt.z * 3.0, vAt.y * 0.3 + seed)).b;
    float tip = smoothstep(0.55, 1.0, u);
    light = (vSecond * (0.3 + 0.8 * (1.0 - side) + 0.3 * n) + vFirst * tip * 1.8 * (1.0 - side)) * body;
    cover = body;
  } else if (vKind == ${TRAILS.arc}) {
    float core = exp(-side * side * 90.0), halo = exp(-side * side * 7.0) - 0.0009;
    float beat = 0.55 + 0.75 * texelFetch(uNoise, ivec2(int(age * 40.0) & 127, int(seed * 127.0)), 0).a;
    light = (vFirst * core * 6.0 + vSecond * halo * 1.1) * beat;
  } else if (vKind == ${TRAILS.thread}) {
    float core = exp(-side * side * 40.0), halo = exp(-side * side * 5.0) - 0.0067;
    light = (vFirst * core * 2.4 + vSecond * halo * 0.8) * u * u * cap;
  } else {
    // A pillar: streaks running up it, thinner and fainter as it rises.
    float n = texture2D(uNoise, vec2(vAt.y * 0.32 + seed, vAt.z * 0.35 - age * 0.9)).r;
    float m = texture2D(uNoise, vec2(vAt.y * 0.7 - seed, vAt.z * 0.5 - age * 1.5)).g;
    float body = exp(-side * side * 3.6) - 0.027;
    float core = exp(-side * side * 26.0);
    float high = pow(1.0 - vAt.z, 1.5) * smoothstep(0.0, 0.03, vAt.z);
    light = (vSecond * body * (0.25 + 1.5 * smoothstep(0.35, 0.8, n * 0.6 + m * 0.4)) + vFirst * core * 0.9) * high * left;
  }
  gl_FragColor = vec4(light * vTime.z * left * uGain, clamp(cover * vCover * left, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const LISTS = [
  ["aFrom", 4],
  ["aBend", 4],
  ["aTo", 4],
  ["aShape", 4],
  ["aTwist", 4],
  ["aFirst", 3],
  ["aSecond", 3],
] as const;

export class Trails {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private next = 0;
  private until = new Float64Array(MAX);

  constructor(
    noise: Texture,
    private now: { value: number },
    gain: { value: number },
    unit: { value: number },
  ) {
    const at: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= STEPS; i++) {
      at.push(i / STEPS, -1, 0, i / STEPS, 1, 0);
      if (i < STEPS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(index);
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
    for (const [name, size] of LISTS) {
      const a = new InstancedBufferAttribute(new Float32Array(MAX * size), size);
      a.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, a);
    }
    geometry.instanceCount = 0;
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uNow: now, uNoise: { value: noise }, uGain: gain, uUnit: unit },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
  }

  let(o: Trail): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    const { geometry } = this.mesh;
    const born = this.now.value + (o.delay ?? 0);
    this.until[i] = born + o.flight + o.fade;
    const b = bendOf(o);
    const set = (name: string, ...v: number[]) => {
      const a = geometry.getAttribute(name) as InstancedBufferAttribute;
      a.array.set(v, i * a.itemSize);
      a.needsUpdate = true;
    };
    set("aFrom", o.from.x, o.from.y, o.from.z, born);
    set("aBend", b.x, b.y, b.z, o.flight);
    set("aTo", o.to.x, o.to.y, o.to.z, o.fade);
    set("aShape", TRAILS[o.kind], o.width, o.length ?? 0.55, o.seed ?? Math.random());
    set("aTwist", o.twist ?? 0, o.turns ?? 1.5, o.strength ?? 1, o.cover ?? 1);
    set("aFirst", o.colors[0].r, o.colors[0].g, o.colors[0].b);
    set("aSecond", o.colors[1].r, o.colors[1].g, o.colors[1].b);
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
