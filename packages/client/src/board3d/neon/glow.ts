/**
 * The city's light, baked once (PLAN-AA): the lights that do not move (the signs, the roofs' lamps, the bar's, and the
 * streets' glow, block by block) gathered in a coarse cube of light. A wall, a roof, a drop of rain or the smog reads
 * there, in one lookup, the light that reaches its place: a sign colors the wall it hangs on, the roof under it and the
 * air around it, and one more sign costs nothing. The lights that move or change are lamps (`lamps.ts`).
 */
import {
  Color,
  type ColorRepresentation,
  Data3DTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
  Vector3,
} from "three";
import type { NeonPlan } from "./plan";

const [NX, NY, NZ] = [72, 16, 52];
/** From under the streets to a little over our roof. */
const BOTTOM = -25;
const TOP = 6;

export class GlowVolume {
  private light = new Float32Array(NX * NY * NZ * 3);
  private texels = new Uint16Array(NX * NY * NZ * 4);
  readonly texture = new Data3DTexture(this.texels, NX, NY, NZ);
  readonly uniforms = {
    uGlowMap: { value: this.texture },
    /** The cube's corner, and the share of it a unit covers. */
    uGlowAt: { value: new Vector3() },
    uGlowBy: { value: new Vector3(1, 1, 1) },
  };
  private cell = new Vector3(1, 1, 1);
  private color = new Color();

  constructor() {
    this.texture.format = RGBAFormat;
    this.texture.type = HalfFloatType;
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.unpackAlignment = 1;
  }

  /** Dark, laid over a plan; `under`: the light of the streets at a place, `rise`: how high it climbs. */
  lay(plan: NeonPlan, under: (x: number, z: number) => Color, rise: number): void {
    const { roof } = plan;
    const at = this.uniforms.uGlowAt.value.set(roof.x0 - 34, BOTTOM, roof.z0 - 46);
    const size = new Vector3(roof.x1 + 34 - at.x, TOP - BOTTOM, roof.z1 + 10 - at.z);
    this.uniforms.uGlowBy.value.set(1 / size.x, 1 / size.y, 1 / size.z);
    this.cell.set(size.x / NX, size.y / NY, size.z / NZ);
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++) {
        const c = under(at.x + (i + 0.5) * this.cell.x, at.z + (k + 0.5) * this.cell.z);
        for (let j = 0; j < NY; j++) {
          const share = Math.exp((-(j + 0.5) * this.cell.y) / rise);
          this.light.set([c.r * share, c.g * share, c.b * share], ((k * NY + j) * NX + i) * 3);
        }
      }
  }

  /** One more light: its strength one unit away, how far it reaches. */
  add(x: number, y: number, z: number, color: ColorRepresentation, power: number, reach: number): void {
    const { x: ax, y: ay, z: az } = this.uniforms.uGlowAt.value;
    const { x: cx, y: cy, z: cz } = this.cell;
    const c = this.color.set(color).multiplyScalar(power);
    const span = (v: number, a: number, size: number, n: number): [number, number] => [
      Math.max(0, Math.floor((v - reach - a) / size)),
      Math.min(n - 1, Math.floor((v + reach - a) / size)),
    ];
    const [i0, i1] = span(x, ax, cx, NX);
    const [j0, j1] = span(y, ay, cy, NY);
    const [k0, k1] = span(z, az, cz, NZ);
    for (let k = k0; k <= k1; k++)
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const d2 = (ax + (i + 0.5) * cx - x) ** 2 + (ay + (j + 0.5) * cy - y) ** 2 + (az + (k + 0.5) * cz - z) ** 2;
          const edge = 1 - d2 / (reach * reach);
          if (edge <= 0) continue;
          const share = (edge * edge) / (d2 + 1);
          const n = ((k * NY + j) * NX + i) * 3;
          this.light[n] = (this.light[n] as number) + c.r * share;
          this.light[n + 1] = (this.light[n + 1] as number) + c.g * share;
          this.light[n + 2] = (this.light[n + 2] as number) + c.b * share;
        }
  }

  /** The light at a place (the nearest cell's). */
  at(x: number, y: number, z: number, out = new Color()): Color {
    const { x: ax, y: ay, z: az } = this.uniforms.uGlowAt.value;
    const clip = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v)));
    const i = clip((x - ax) / this.cell.x, NX);
    const j = clip((y - ay) / this.cell.y, NY);
    const k = clip((z - az) / this.cell.z, NZ);
    return out.fromArray(this.light, ((k * NY + j) * NX + i) * 3);
  }

  /** Sent to the shaders. */
  bake(): void {
    for (let n = 0; n < NX * NY * NZ; n++) {
      for (let c = 0; c < 3; c++) this.texels[n * 4 + c] = DataUtils.toHalfFloat(this.light[n * 3 + c] as number);
      this.texels[n * 4 + 3] = 0x3c00;
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

export const GLOW_GLSL = /* glsl */ `
uniform sampler3D uGlowMap;
uniform vec3 uGlowAt;
uniform vec3 uGlowBy;
/** The light of the city at a place. */
vec3 glowAt(vec3 p) {
  return texture(uGlowMap, (p - uGlowAt) * uGlowBy).rgb;
}
`;
