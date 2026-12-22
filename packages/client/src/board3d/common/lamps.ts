/**
 * A diorama's lamps (PLAN-Z, PLAN-AA): every lantern, spirit flame and lit window of the shrine, every screen, flying car
 * and hologram of the city lights what stands around it, without a light of three.js for each (a scene light costs on
 * every pixel, and one more compiles every material again). Their places and colors sit in two uniform arrays that the
 * materials (each diorama's `surface.ts`), the water and the mist share. No shadows: the diorama's key light and its fire
 * cast them. (The city's lights that never change are baked instead: `neon/glow.ts`.)
 *
 * A pixel never goes through them all: the ground is cut into cells, and a small texture (the lamps' map), written again
 * at each frame, lists for each cell the few lamps that matter there, once for the solid things, once for the water, once
 * for the mist (`LISTS`). Shaders read them with `eachLamp`.
 */
import {
  Color,
  type ColorRepresentation,
  DataTexture,
  NearestFilter,
  RGBAFormat,
  UnsignedByteType,
  type Vector3,
  Vector4,
} from "three";

/** Lamps lit at once, at most (the arrays' length). */
export const MAX_LAMPS = 64;

/** The map: its first corner, its cells (diorama units a side, how many); the lamps a cell holds at most. */
const MAP = { x0: -20, z0: -15, cell: 0.8, nx: 50, nz: 34 } as const;
export const SLOTS = 24;

/** The map's lists. */
export const LISTS = {
  /** Lamps whose light reaches a place. */
  solid: 0,
  /** The same for the water, which mirrors them from further away. */
  water: 1,
  /** Lamps whose glow in the mist crosses the line of sight that ends on the water there. */
  air: 2,
} as const;
/** How much further a lamp shows on the water than it lights; the radius of its glow in the mist (for a glow of 1). */
export const WATER_REACH = 1.5;
export const HALO = 1.9;

export interface Lamp {
  at: Vector3 | { x: number; y: number; z: number };
  color: ColorRepresentation;
  /** Its strength: the light on a surface facing it one unit away. */
  power: number;
  /** How far it lights (diorama units). */
  reach: number;
  /** Its glow in the mist (1: as a paper lantern's; 0: hidden, it only lights). */
  glow?: number;
}

export class LampField {
  private cells = new Uint8Array(MAP.nx * MAP.nz * 3 * SLOTS);
  private counts = new Uint8Array(MAP.nx * MAP.nz * 3);
  readonly map = new DataTexture(this.cells, (MAP.nx * SLOTS) / 4, MAP.nz * 3, RGBAFormat, UnsignedByteType);
  readonly uniforms = {
    uLampAt: { value: Array.from({ length: MAX_LAMPS }, () => new Vector4(0, -1000, 0, 0.001)) },
    uLampColor: { value: Array.from({ length: MAX_LAMPS }, () => new Vector4()) },
    uLampCount: { value: 0 },
    uLampMap: { value: this.map },
  };
  private rest: { color: Color; glow: number }[] = [];

  constructor() {
    this.map.minFilter = NearestFilter;
    this.map.magFilter = NearestFilter;
    this.map.needsUpdate = true;
  }

  get count(): number {
    return this.rest.length;
  }

  /** All out (the diorama is built again). */
  clear(): void {
    this.rest = [];
    this.uniforms.uLampCount.value = 0;
    this.cells.fill(0);
    this.map.needsUpdate = true;
  }

  /** One more lamp: its number, or -1 when the arrays are full. */
  add(lamp: Lamp): number {
    const i = this.rest.length;
    if (i >= MAX_LAMPS) return -1;
    this.rest.push({ color: new Color(lamp.color).multiplyScalar(lamp.power), glow: lamp.glow ?? 1 });
    (this.uniforms.uLampAt.value[i] as Vector4).set(lamp.at.x, lamp.at.y, lamp.at.z, lamp.reach);
    this.uniforms.uLampCount.value = i + 1;
    this.shine(i, 1);
    return i;
  }

  /** A lamp's strength now, as a share of its own (its flame wavers; 0: out). */
  shine(i: number, share: number): void {
    const r = this.rest[i];
    if (!r) return;
    (this.uniforms.uLampColor.value[i] as Vector4).set(r.color.r * share, r.color.g * share, r.color.b * share, r.glow);
  }

  /** A lamp of another color now, `power` strong (a firework's burst). */
  tint(i: number, color: Color, power: number): void {
    const r = this.rest[i];
    if (!r) return;
    (this.uniforms.uLampColor.value[i] as Vector4).set(color.r * power, color.g * power, color.b * power, r.glow);
  }

  move(i: number, x: number, y: number, z: number): void {
    const at = this.uniforms.uLampAt.value[i];
    if (!at) return;
    at.x = x;
    at.y = y;
    at.z = z;
  }

  /** Writes the map for where the lamps are now; `eye`: the viewer (their glows in the mist lie along the sight). */
  chart(eye: { x: number; y: number; z: number }, water: number): void {
    this.cells.fill(0);
    this.counts.fill(0);
    for (let i = 0; i < this.rest.length; i++) {
      const at = this.uniforms.uLampAt.value[i] as Vector4;
      const color = this.uniforms.uLampColor.value[i] as Vector4;
      if (color.x + color.y + color.z <= 0) continue;
      this.list(LISTS.solid, i, at.x, at.z, at.w, at.w, true);
      this.list(LISTS.water, i, at.x, at.z, at.w * WATER_REACH, at.w * WATER_REACH, true);
      // The lines of sight that cross its glow, followed down to the water: an ellipse, longer the lower they come in.
      const wide = HALO * color.w * 1.1;
      const drop = eye.y - at.y;
      if (wide <= 0 || drop < 1) continue;
      const k = (eye.y - water) / drop;
      const dx = at.x - eye.x;
      const dz = at.z - eye.z;
      const flat = Math.hypot(dx, dz);
      const [ux, uz] = flat > 1e-3 ? [dx / flat, dz / flat] : [1, 0];
      const across = wide * k;
      const along = (across * Math.hypot(flat, drop)) / drop;
      this.list(
        LISTS.air,
        i,
        eye.x + dx * k,
        eye.z + dz * k,
        Math.hypot(along * ux, across * uz),
        Math.hypot(along * uz, across * ux),
        false,
      );
    }
    this.map.needsUpdate = true;
  }

  /** Adds a lamp to a list in the cells of a rectangle around (x, z), or of the disc it holds (`round`). */
  private list(list: number, lamp: number, x: number, z: number, rx: number, rz: number, round: boolean): void {
    const { x0, z0, cell, nx, nz } = MAP;
    const clip = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v / cell)));
    const c1 = clip(x + rx - x0, nx);
    const j1 = clip(z + rz - z0, nz);
    for (let j = clip(z - rz - z0, nz); j <= j1; j++) {
      // The cells at the edges hold what lies beyond them too.
      const top = j === 0 ? Number.NEGATIVE_INFINITY : z0 + j * cell;
      const bottom = j === nz - 1 ? Number.POSITIVE_INFINITY : z0 + (j + 1) * cell;
      const dz = Math.max(top - z, z - bottom, 0);
      for (let c = clip(x - rx - x0, nx); c <= c1; c++) {
        const left = c === 0 ? Number.NEGATIVE_INFINITY : x0 + c * cell;
        const right = c === nx - 1 ? Number.POSITIVE_INFINITY : x0 + (c + 1) * cell;
        const dx = Math.max(left - x, x - right, 0);
        if (round && dx * dx + dz * dz > rx * rx) continue;
        const n = (list * nz + j) * nx + c;
        const held = this.counts[n] as number;
        if (held >= SLOTS) continue;
        this.cells[n * SLOTS + held] = lamp + 1;
        this.counts[n] = held + 1;
      }
    }
  }

  /** The lamps a list holds at a place (as the shaders read it). */
  listed(list: number, x: number, z: number): number[] {
    const { x0, z0, cell, nx, nz } = MAP;
    const clip = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v / cell)));
    const n = (list * nz + clip(z - z0, nz)) * nx + clip(x - x0, nx);
    return [...this.cells.subarray(n * SLOTS, n * SLOTS + (this.counts[n] as number))].map((v) => v - 1);
  }

  dispose(): void {
    this.map.dispose();
  }
}

/** A candle behind paper: its strength at a time, about 1, each with its own `phase`. */
export function candle(t: number, phase: number): number {
  return (
    0.9 +
    0.07 * Math.sin(t * 5.3 + phase) +
    0.06 * Math.sin(t * 9.7 + phase * 2.3) * Math.sin(t * 1.9 + phase) +
    0.03 * Math.sin(t * 17 + phase * 5)
  );
}

export const LAMPS_GLSL = /* glsl */ `
uniform vec4 uLampAt[${MAX_LAMPS}];
uniform vec4 uLampColor[${MAX_LAMPS}];
uniform int uLampCount;
uniform sampler2D uLampMap;
/** The light of a lamp at a distance (squared), gone at its reach. */
float lampFall(float d2, float reach) {
  float edge = max(0.0, 1.0 - d2 / (reach * reach));
  return edge * edge / (d2 + 0.03);
}
/** Where a list of the lamps' map starts for a place. */
ivec2 lampCell(vec2 at, int list) {
  ivec2 c = ivec2(clamp((at - vec2(${MAP.x0.toFixed(1)}, ${MAP.z0.toFixed(1)})) / ${MAP.cell.toFixed(2)}, vec2(0.0), vec2(${MAP.nx - 1}.0, ${MAP.nz - 1}.0)));
  return ivec2(c.x * ${SLOTS / 4}, c.y + list * ${MAP.nz});
}
`;

/** GLSL: `body` for each lamp that a list holds at a place (`at`, a vec2 expression); the lamp's number is `i`. */
export function eachLamp(list: keyof typeof LISTS, at: string, body: string): string {
  return /* glsl */ `{
  ivec2 lCell = lampCell(${at}, ${LISTS[list]});
  vec4 lFour = vec4(0.0);
  for (int n = 0; n < ${SLOTS}; n++) {
    if ((n & 3) == 0) lFour = texelFetch(uLampMap, lCell + ivec2(n >> 2, 0), 0) * 255.0 + 0.5;
    int i = int(lFour.x) - 1;
    lFour = lFour.yzwx;
    if (i < 0) break;
    ${body}
  }
}`;
}

const fixed = (n: number) => n.toFixed(4);

/** The lamps within reach: a diffuse light that wraps a little around the shape, a highlight. */
export function lampsGlsl(share: number, through: number): string {
  if (share <= 0) return "";
  return /* glsl */ `{
  vec3 lN = inverseTransformDirection(normal, viewMatrix);
  vec3 lV = normalize(cameraPosition * uUnit - vPlace);
  float lA = max(material.roughness * material.roughness, 0.012);
  float lA2 = lA * lA;
  vec3 lDiffuse = vec3(0.0);
  vec3 lSpecular = vec3(0.0);
  ${eachLamp(
    "solid",
    "vPlace.xz",
    `vec3 d = uLampAt[i].xyz - vPlace;
    float d2 = dot(d, d);
    float reach = uLampAt[i].w;
    if (d2 > reach * reach) continue;
    vec3 L = d * inversesqrt(d2 + 1e-4);
    vec3 light = uLampColor[i].rgb * lampFall(d2, reach);
    float nl = dot(lN, L);
    lDiffuse += light * max(0.0, (nl + 0.18) / 1.18)${through > 0 ? ` + light * max(0.0, -nl) * ${fixed(through)}` : ""};
    vec3 H = normalize(L + lV);
    float nh = max(dot(lN, H), 0.0);
    float q = nh * nh * (lA2 - 1.0) + 1.0;
    lSpecular += light * max(nl, 0.0) * lA2 / (12.57 * q * q * mix(0.35, 1.0, lA));`,
  )}
  reflectedLight.directDiffuse += lDiffuse * material.diffuseContribution * ${fixed(share)} * RECIPROCAL_PI;
  reflectedLight.directSpecular += lSpecular * material.specularColorBlended * ${fixed(share)};
}
`;
}
