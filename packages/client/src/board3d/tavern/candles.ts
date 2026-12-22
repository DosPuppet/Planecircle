/**
 * Candles (PLAN-AB): on the table's far side, on the mantel, on the tables, in the lanterns. Each has its body among the
 * painted works, its flame (all of them one mesh, facing the viewer, each wavering by itself) and, for most, a lamp of
 * the shared field, whose shadows are baked with the hearth's (`shadows.ts`).
 */
import {
  AdditiveBlending,
  type BufferGeometry,
  type ColorRepresentation,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { type Joinery, type Triple, tube } from "../common/kit";
import { candle as flicker } from "../common/lamps";
import { hash } from "../common/noise";
import { OUT } from "./fire";
import { ball, PAINTS, tinted, turned } from "./kit";
import type { Room } from "./room";

export interface Flame {
  at: Vector3;
  size: number;
}

export interface Glow {
  color?: ColorRepresentation;
  power?: number;
  reach?: number;
  glow?: number;
}

/** The flames lit so far, and their lamps. */
export class Candles {
  private flames: Flame[] = [];
  private lamps: { i: number; phase: number }[] = [];

  constructor(private room: Room) {}

  /** A flame; with `glow`, its lamp. */
  light(at: Vector3, size: number, glow?: Glow): void {
    this.flames.push({ at, size });
    if (glow) this.lamp(new Vector3(at.x, at.y + size * 0.5, at.z), glow);
  }

  /** A lamp without a flame of its own (a lantern's horn panes, several candles together). */
  lamp(at: Vector3, glow: Glow): void {
    const i = this.room.lamps.add({
      at,
      color: glow.color ?? "#ffa14a",
      power: glow.power ?? 0.75,
      reach: glow.reach ?? 3.2,
      glow: glow.glow ?? 0.55,
    });
    if (i >= 0) this.lamps.push({ i, phase: this.lamps.length * 1.7 });
  }

  /** Every flame in one mesh; `stir`: how much a draught lays them down (0: none). */
  build(): { mesh: Mesh; update(time: number, stir: number): void; dispose(): void } {
    const { room, flames, lamps } = this;
    const g = new InstancedBufferGeometry();
    const quad = new PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute("position", quad.getAttribute("position"));
    const at = new Float32Array(Math.max(1, flames.length) * 4);
    const seed = new Float32Array(Math.max(1, flames.length));
    flames.forEach((f, i) => {
      at.set([f.at.x, f.at.y, f.at.z, f.size], i * 4);
      seed[i] = hash(i, 5, 11);
    });
    g.setAttribute("aAt", new InstancedBufferAttribute(at, 4));
    g.setAttribute("aSeed", new InstancedBufferAttribute(seed, 1));
    g.instanceCount = flames.length;
    const stir = { value: 0 };
    const material = new ShaderMaterial({
      vertexShader: /* glsl */ `
attribute vec4 aAt;
attribute float aSeed;
uniform float uTime;
varying vec2 vAt;
varying vec2 vSelf;
void main() {
  // The halo's card: four flames wide; the flame stands at its middle.
  vAt = position.xy * vec2(4.0, 4.0);
  vSelf = vec2(aSeed, uTime);
  float size = aAt.w * length(modelMatrix[0].xyz);
  vec4 root = viewMatrix * modelMatrix * vec4(aAt.xyz, 1.0);
  // Where the room's up points on the screen, there.
  vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  vec2 rise = normalize(up.xy * -root.z + root.xy * up.z);
  root.xy += (rise * (vAt.y + 0.42) + vec2(rise.y, -rise.x) * vAt.x) * size;
  root.z += size * 0.4;
  gl_Position = projectionMatrix * root;
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uNoise;
uniform float uStir;
varying vec2 vAt;
varying vec2 vSelf;
void main() {
  float s = clamp(vAt.y + 0.5, 0.0, 1.4);
  float n = texture2D(uNoise, vec2(vSelf.x * 7.0 + vAt.y * 0.05, vSelf.y * 0.11 + vSelf.x)).g - 0.5;
  float quick = sin(vSelf.y * (9.0 + 5.0 * vSelf.x) + vSelf.x * 60.0) * 0.03;
  float lean = (n * 0.55 + quick + uStir * (0.5 + n)) * s * s;
  float tall = 1.0 + n * 0.5 - uStir * 0.3;
  float y = s / tall;
  // A drop drawn out upwards.
  float wide = 0.2 * pow(clamp(y * 3.2, 0.0, 1.0), 0.6) * pow(max(0.0, 1.0 - y), 0.72) * 1.55;
  float d = abs(vAt.x - lean) / max(wide, 1e-3);
  float body = smoothstep(1.0, 0.35, d) * step(0.0, y) * step(y, 1.0);
  float heart = smoothstep(0.8, 0.0, d) * smoothstep(0.05, 0.4, y) * smoothstep(1.0, 0.45, y);
  vec3 col = mix(vec3(0.16, 0.26, 0.9) * 0.4, vec3(1.0, 0.5, 0.12), smoothstep(0.02, 0.3, y)) * body * 1.8;
  col += vec3(1.0, 0.78, 0.42) * heart * 4.5;
  float r = length(vec2(vAt.x, vAt.y - 0.05));
  col += vec3(1.0, 0.45, 0.13) * (exp(-r * 2.6) * 0.5 + exp(-r * 7.0) * 0.6) * smoothstep(2.0, 1.2, r) * (0.9 + n * 0.5);
  gl_FragColor = vec4(col, 1.0);
  ${OUT}
}`,
      uniforms: { uNoise: room.uniforms.uNoise, uTime: room.uniforms.uTime, uStir: stir },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new Mesh(g as BufferGeometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return {
      mesh,
      update(time, s) {
        stir.value = s;
        for (const { i, phase } of lamps) room.lamps.shine(i, flicker(time * 1.15, phase) * (1 - 0.35 * s));
      },
      dispose() {
        g.dispose();
        quad.dispose();
        material.dispose();
      },
    };
  }
}

/** A candle of wax, `tall` high: runs of wax down its side. It gives the place of its flame's foot. */
export function wax(w: Joinery, at: Triple, tall: number, r = 0.045, seed = 0, dye = "#e6d3a4"): Vector3 {
  const p = tinted(PAINTS.wax, dye);
  turned(
    w,
    { ...p, glow: 0.12 },
    [
      [r * 1.12, 0],
      [r, tall * 0.3],
      [r * 0.98, tall - r * 0.3],
      [r * 1.08, tall],
      [r * 0.7, tall - r * 0.12],
      [0, tall - r * 0.35],
    ],
    at,
    9,
  );
  for (let i = 0; i < 4; i++) {
    const a = hash(i, seed, 3) * 6.28;
    const run = tall * (0.25 + 0.5 * hash(i, seed, 4));
    ball(
      w,
      { ...p, glow: 0.12 },
      r * 0.26,
      [at[0] + Math.cos(a) * r, at[1] + tall - run * 0.5, at[2] + Math.sin(a) * r],
      [1, (run * 0.5) / (r * 0.26), 1],
      undefined,
      5,
    );
  }
  w.box(PAINTS.black, [0.008, r * 0.8, 0.008], [at[0], at[1] + tall + r * 0.1, at[2]]);
  return new Vector3(at[0], at[1] + tall + r * 0.3, at[2]);
}

/** A brass candelabrum, `size` high without its candles: a foot, a stem, `arms` around it and one on top. */
export function candelabrum(w: Joinery, at: Triple, size: number, arms: number, turn = 0): Vector3[] {
  const s = size;
  const brass = PAINTS.brass;
  turned(
    w,
    brass,
    [
      [0.17 * s, 0],
      [0.175 * s, 0.03 * s],
      [0.12 * s, 0.06 * s],
      [0.05 * s, 0.1 * s],
      [0.032 * s, 0.17 * s],
      [0.058 * s, 0.23 * s],
      [0.026 * s, 0.29 * s],
      [0.022 * s, 0.5 * s],
      [0.05 * s, 0.56 * s],
      [0.022 * s, 0.62 * s],
      [0.02 * s, 0.86 * s],
      [0.05 * s, 0.92 * s],
      [0.03 * s, 0.98 * s],
      [0.07 * s, 1.0 * s],
      [0.0, 1.0 * s],
    ],
    at,
    12,
  );
  const cups: Vector3[] = [new Vector3(at[0], at[1] + s, at[2])];
  for (let i = 0; i < arms; i++) {
    const a = turn + (i / arms) * 2 * Math.PI;
    const [c, n] = [Math.cos(a), Math.sin(a)];
    const points: Vector3[] = [];
    for (let k = 0; k <= 10; k++) {
      const u = k / 10;
      const out = 0.3 * s * Math.sin((u * Math.PI) / 2) ** 0.8;
      const y = 0.6 * s - 0.09 * s * Math.sin(u * Math.PI) + 0.2 * s * u ** 2.2;
      points.push(new Vector3(at[0] + c * out, at[1] + y, at[2] + n * out));
    }
    w.add(brass, tube(points, 0.014 * s, 6));
    const tip = points[10] as Vector3;
    turned(
      w,
      brass,
      [
        [0.012 * s, 0],
        [0.045 * s, 0.02 * s],
        [0.055 * s, 0.05 * s],
        [0, 0.05 * s],
      ],
      [tip.x, tip.y, tip.z],
      9,
    );
    cups.push(new Vector3(tip.x, tip.y + 0.05 * s, tip.z));
  }
  return cups;
}
