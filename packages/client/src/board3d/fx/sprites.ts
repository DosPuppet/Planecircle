/**
 * The sprites of the 3D board's effects (PLAN-AC): sparks, embers, smoke, leaves, splinters of ice, feathers, drops, by
 * the thousand. Each is thrown once and then flies by itself in the vertex shader, a function of the time since: nothing to
 * move on the processor, nothing to send again. Instances of one quad, not GL points (they take a slow path on some
 * renderers, and their size is capped). One draw, light added or covering (dark smoke) as each sprite says.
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
import { SHAPES, type Shape } from "./textures";

/** At most this many at once (the oldest give way). */
export const MAX_SPRITES = 4096;

export type Range = readonly [number, number];
export interface Point {
  x: number;
  y: number;
  z: number;
}

/** A card's outline or surface to start from: its size, its turn (radians, clockwise from above). */
export interface Outline {
  w: number;
  h: number;
  turn?: number;
}

export interface Throw {
  at: Point;
  count: number;
  shape: Shape;
  /** Its color at first and at the end; bright (above 1), the bloom takes it. */
  colors: readonly Color[];
  fade?: readonly Color[];
  /** How much of what is behind it hides (0: light only; 1: solid). */
  cover?: number;
  /** World units per second. */
  speed: Range;
  /** Share of the speed straight up (0: along the table; 1: up; negative: down). */
  up: number;
  /** How far `up` spreads (0: none). */
  spread?: number;
  /** Seconds. */
  life: Range;
  /** World units; `grow`: its size at the end, as a share of the first. */
  size: Range;
  grow?: number;
  /** Fall (world units/s²; negative: it rises). */
  gravity?: number;
  /** Slowed by the air: the share of its speed lost a second, about. */
  drag?: number;
  /** Turns around the center (radians a second), or itself on the spot (`spin`). */
  swirl?: number;
  spin?: number;
  /** Drawn long along its flight, by this much for each unit of speed. */
  stretch?: number;
  /** Starts within this radius of the center, or on a ring of it (`ring`), or on a card's edge or surface. */
  radius?: number;
  ring?: number;
  edge?: Outline;
  area?: Outline;
  /** Goes back to the center by the end of its life (magic gathering). */
  gather?: boolean;
  /** A direction it is thrown to (along the table, unit), and how tightly (0: anywhere, 1: straight). */
  towards?: { x: number; z: number; tight: number };
  /** Seconds before it starts, at most (thrown over a while). */
  over?: number;
}

const FLOATS = 28;

/**
 * How large a shape's cell is drawn for the size asked, that of the thing one sees: a spark is a thin line in its cell, a
 * glow fades long before the edge.
 */
const CELL: Record<Shape, number> = {
  glow: 2.1,
  spark: 2.6,
  smoke: 1.3,
  leaf: 1.6,
  shard: 1.7,
  star: 1.6,
  feather: 1.7,
  drop: 1.6,
};

const VERTEX = /* glsl */ `
uniform float uNow;
uniform float uUnit;
attribute vec4 aFrom;    // where it starts, when
attribute vec4 aSpeed;   // its speed, its life
attribute vec4 aLook;    // size, size at the end (share), shape, turn
attribute vec4 aFlight;  // gravity, drag, swirl, spin
attribute vec4 aCenter;  // what it turns around, 1: goes back to it
attribute vec4 aFirst;   // color, cover
attribute vec4 aLast;    // color, stretch
varying vec2 vUv;
varying vec4 vColor;
varying float vHigh;
void main() {
  float age = uNow - aFrom.w;
  float life = aSpeed.w;
  if (age < 0.0 || age >= life) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vUv = vec2(0.0);
    vColor = vec4(0.0);
    vHigh = 0.0;
    return;
  }
  float t = age / life;
  float drag = max(aFlight.y, 0.001);
  float kept = exp(-drag * age);
  vec3 p = aFrom.xyz + aSpeed.xyz * (1.0 - kept) / drag;
  p.y -= 0.5 * aFlight.x * age * age;
  vec3 v = aSpeed.xyz * kept - vec3(0.0, aFlight.x * age, 0.0);
  vec3 r = p - aCenter.xyz;
  float a = aFlight.z * age;
  float c = cos(a), s = sin(a);
  r.xz = vec2(c * r.x - s * r.z, s * r.x + c * r.z);
  float back = aCenter.w * t * t * t;
  r *= 1.0 - back;
  if (aCenter.w > 0.5) v = -r;
  p = aCenter.xyz + r;
  float size = aLook.x * mix(1.0, aLook.y, t) * smoothstep(0.0, 0.08, t);
  // What falls on the table hops, less and less.
  if (p.y < 0.03) p.y = 0.03 + min(0.12, (0.03 - p.y) * 0.16) * abs(sin(age * 9.0));
  vec4 mv = viewMatrix * vec4(p * uUnit, 1.0);
  vec2 corner = position.xy;
  vec2 axis = vec2(0.0, 1.0);
  float longer = 1.0;
  if (aLast.w > 0.0) {
    vec3 vv = (viewMatrix * vec4(v, 0.0)).xyz;
    float l = length(vv.xy);
    axis = l > 1e-4 ? vv.xy / l : axis;
    longer = 1.0 + aLast.w * l;
  } else {
    float turn = aLook.w + aFlight.w * age;
    axis = vec2(-sin(turn), cos(turn));
  }
  vec2 off = (corner.x * vec2(axis.y, -axis.x) + corner.y * longer * axis) * size;
  mv.xy += off * uUnit;
  // Its height over the table there: a sprite that meets the table melts into it, no edge.
  // (A streak is thin enough to cross it.)
  vHigh = aLast.w > 0.0 ? 1.0 : (p.y + off.y * viewMatrix[1][1]) / max(size * 0.3, 1e-3);
  gl_Position = projectionMatrix * mv;
  float cell = aLook.z;
  vUv = (vec2(mod(cell, 4.0), floor(cell / 4.0)) + vec2(corner.x + 0.5, 0.5 - corner.y) * 0.98 + 0.01) / vec2(4.0, 2.0);
  // In at once, out gently.
  float shown = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.45, 1.0, t));
  vColor = vec4(mix(aFirst.rgb, aLast.rgb, smoothstep(0.0, 0.75, t)), aFirst.w) * shown;
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uSheet;
uniform float uGain;
varying vec2 vUv;
varying vec4 vColor;
varying float vHigh;
void main() {
  float mask = texture2D(uSheet, vUv).r * clamp(vHigh, 0.0, 1.0);
  if (mask < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb * mask * uGain, vColor.a * mask);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const rand = (r: Range) => r[0] + Math.random() * (r[1] - r[0]);

/** A point on a card's edge, and the direction out of the card there (along the table). */
export function onEdge(o: Outline, share: number): { x: number; z: number; nx: number; nz: number } {
  const around = 2 * (o.w + o.h) * (((share % 1) + 1) % 1);
  let x: number;
  let z: number;
  let nx = 0;
  let nz = 0;
  if (around < o.w) [x, z, nz] = [around - o.w / 2, -o.h / 2, -1];
  else if (around < o.w + o.h) [x, z, nx] = [o.w / 2, around - o.w - o.h / 2, 1];
  else if (around < 2 * o.w + o.h) [x, z, nz] = [o.w * 1.5 + o.h - around, o.h / 2, 1];
  else [x, z, nx] = [-o.w / 2, 2 * o.w + 1.5 * o.h - around, -1];
  return turned({ x, z, nx, nz }, o.turn ?? 0);
}

function turned(p: { x: number; z: number; nx: number; nz: number }, a: number) {
  if (!a) return p;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x * c - p.z * s, z: p.x * s + p.z * c, nx: p.nx * c - p.nz * s, nz: p.nx * s + p.nz * c };
}

export class Sprites {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private data = new Float32Array(MAX_SPRITES * FLOATS);
  private next = 0;
  /** The sprites thrown together, and when the last of them is gone. */
  private thrown: { until: number; count: number }[] = [];
  /** How many of those asked for are thrown (the quality's share). */
  density = 1;

  constructor(
    sheet: Texture,
    private now: { value: number },
    gain: { value: number },
    /** World units in one of the effects' (`Stage.unit`). */
    unit: { value: number },
  ) {
    const quad = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute("position", quad.getAttribute("position"));
    // Seven attributes, each a slice of the same rows: one array each (a plain attribute may update a part of itself).
    for (const [i, name] of ["aFrom", "aSpeed", "aLook", "aFlight", "aCenter", "aFirst", "aLast"].entries()) {
      const a = new InstancedBufferAttribute(this.data.subarray(i * MAX_SPRITES * 4, (i + 1) * MAX_SPRITES * 4), 4);
      a.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, a);
    }
    geometry.instanceCount = 0;
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uNow: now, uSheet: { value: sheet }, uGain: gain, uUnit: unit },
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
  }

  /** Sprites in the air now. */
  get count(): number {
    return this.thrown.reduce((n, g) => n + g.count, 0);
  }

  throw(o: Throw): void {
    // (A few are always thrown: a small effect stays an effect at the lowest quality.)
    const count = Math.min(MAX_SPRITES, Math.max(Math.min(o.count, 4), Math.round(o.count * this.density)));
    const first = this.next;
    let until = this.now.value;
    const set = (list: number, i: number, x: number, y: number, z: number, w: number) => {
      const at = (list * MAX_SPRITES + i) * 4;
      this.data[at] = x;
      this.data[at + 1] = y;
      this.data[at + 2] = z;
      this.data[at + 3] = w;
    };
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX_SPRITES;
      const a = Math.random() * Math.PI * 2;
      let dx = Math.cos(a);
      let dz = Math.sin(a);
      let { x, z } = o.at;
      if (o.edge) {
        const p = onEdge(o.edge, (n + Math.random()) / count);
        x += p.x;
        z += p.z;
        dx = p.nx + (Math.random() - 0.5) * 0.7;
        dz = p.nz + (Math.random() - 0.5) * 0.7;
      } else if (o.area) {
        const p = turned(
          { x: (Math.random() - 0.5) * o.area.w, z: (Math.random() - 0.5) * o.area.h, nx: 0, nz: 0 },
          o.area.turn ?? 0,
        );
        x += p.x;
        z += p.z;
      } else {
        const r = o.ring ?? Math.sqrt(Math.random()) * (o.radius ?? 0);
        x += dx * r;
        z += dz * r;
      }
      if (o.towards) {
        const { tight } = o.towards;
        dx = dx * (1 - tight) + o.towards.x * tight;
        dz = dz * (1 - tight) + o.towards.z * tight;
      }
      const speed = rand(o.speed);
      const up = Math.min(1, Math.max(-1, o.up + (Math.random() - 0.5) * (o.spread ?? 0.35)));
      const flat = Math.sqrt(1 - up * up) * speed;
      const life = rand(o.life);
      const born = this.now.value + Math.random() * (o.over ?? 0);
      until = Math.max(until, born + life);
      const color = o.colors[n % o.colors.length] as Color;
      const last = (o.fade ?? o.colors)[n % (o.fade ?? o.colors).length] as Color;
      const either = Math.random() < 0.5 ? -1 : 1;
      set(0, i, x, o.at.y, z, born);
      set(1, i, dx * flat, up * speed, dz * flat, life);
      set(2, i, rand(o.size) * CELL[o.shape], o.grow ?? 0.5, SHAPES[o.shape], Math.random() * Math.PI * 2);
      set(3, i, o.gravity ?? 0, o.drag ?? 0, o.swirl ?? 0, (o.spin ?? 0) * either * (0.5 + Math.random()));
      set(4, i, o.at.x, o.at.y, o.at.z, o.gather ? 1 : 0);
      set(5, i, color.r, color.g, color.b, o.cover ?? 0);
      set(6, i, last.r, last.g, last.b, o.stretch ?? 0);
    }
    if (!count) return;
    this.thrown.push({ until, count });
    const { geometry } = this.mesh;
    // Only what was thrown is sent (in two parts when it goes around the end).
    const parts =
      first + count <= MAX_SPRITES
        ? [[first, count]]
        : [
            [first, MAX_SPRITES - first],
            [0, first + count - MAX_SPRITES],
          ];
    for (const name of ["aFrom", "aSpeed", "aLook", "aFlight", "aCenter", "aFirst", "aLast"]) {
      const attribute = geometry.getAttribute(name) as InstancedBufferAttribute;
      for (const [start = 0, n = 0] of parts) attribute.addUpdateRange(start * 4, n * 4);
      attribute.needsUpdate = true;
    }
    geometry.instanceCount = Math.max(geometry.instanceCount, first + count > MAX_SPRITES ? MAX_SPRITES : first + count);
  }

  /** Forgets the sprites that are gone; true while some are in the air. */
  step(): boolean {
    const now = this.now.value;
    if (this.thrown.some((g) => g.until <= now)) this.thrown = this.thrown.filter((g) => g.until > now);
    if (this.thrown.length) return true;
    this.next = 0;
    this.mesh.geometry.instanceCount = 0;
    return false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
