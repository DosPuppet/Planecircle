/**
 * The neon signs (PLAN-AA): tubes of glass bent into words (`glyphs.ts`), standing off dark boards on the walls, or on
 * frames at our roof's far edge. One mesh for all: each vertex carries its color and its sign's rhythm (it hums, drops out
 * for an instant, or lights stroke after stroke). White-hot at the heart of the tube, its color at the edges. What a sign
 * lights around it is in the city's baked light (`glow.ts`).
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  type ColorRepresentation,
  Matrix4,
  Mesh,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from "three";
import { tube } from "../common/kit";
import type { Air } from "./air";
import { GLYPHS } from "./glyphs";

/** A sign: its words, where its middle is, where it faces, how tall its letters are. */
export interface Sign {
  text: string;
  at: Vector3;
  /** Which way it faces (radians around the vertical; 0: the viewer). */
  turn: number;
  size: number;
  color: ColorRepresentation;
  /** Letters under one another. */
  upright?: boolean;
  /** The tube's radius, as a share of the letters' height. */
  thick?: number;
  /** 0: steady; 1: it falters now and then; 2: its letters light one after the other; 3: a light runs along it. */
  mood?: 0 | 1 | 2 | 3;
}

/** The room a letter takes, as a share of its height. */
const PITCH = 0.92;
const NARROW: Record<string, number> = { I: 0.5, "-": 0.7, " ": 0.5 };

/** How wide and how tall a sign is. */
export function extent(s: Pick<Sign, "text" | "size" | "upright">): { w: number; h: number } {
  const chars = [...s.text];
  if (s.upright) return { w: s.size, h: chars.length * s.size * 1.08 };
  return { w: chars.reduce((w, c) => w + (NARROW[c] ?? 1) * s.size * PITCH, 0), h: s.size };
}

export class Tubes {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private beats: number[] = [];
  private index: number[] = [];
  private n = 0;

  /** Tubes already bent: a geometry, its color, its rhythm (phase, mood). */
  add(g: BufferGeometry, color: ColorRepresentation, phase = 0, mood = 0, at?: Matrix4): this {
    if (at) g.applyMatrix4(at);
    const p = g.getAttribute("position");
    const m = g.getAttribute("normal");
    const c = new Color(color);
    const base = this.positions.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.positions.push(p.getX(i), p.getY(i), p.getZ(i));
      this.normals.push(m.getX(i), m.getY(i), m.getZ(i));
      this.colors.push(c.r, c.g, c.b);
      this.beats.push(phase, mood);
    }
    const index = g.getIndex();
    if (index) for (let i = 0; i < index.count; i++) this.index.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) this.index.push(base + i);
    g.dispose();
    return this;
  }

  /** A line of light through points. */
  line(points: Vector3[], r: number, color: ColorRepresentation, phase = 0, mood = 0): this {
    return this.add(tube(points, r, 5), color, phase, mood);
  }

  sign(s: Sign): this {
    const chars = [...s.text];
    const { w, h } = extent(s);
    const r = s.size * (s.thick ?? 0.045);
    const m = new Matrix4().compose(s.at, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), s.turn), new Vector3(1, 1, 1));
    let x = -w / 2;
    const phase = (this.n++ * 0.377) % 1;
    chars.forEach((c, i) => {
      const wide = s.upright ? s.size : (NARROW[c] ?? 1) * s.size * PITCH;
      const left = s.upright ? -s.size / 2 : x + (wide - s.size) / 2;
      const top = s.upright ? h / 2 - i * s.size * 1.08 - s.size * 0.04 : s.size / 2;
      for (const stroke of GLYPHS[c] ?? []) {
        const points = stroke.map(([a, b]) => new Vector3(left + (a / 10) * s.size, top - (b / 10) * s.size, 0));
        this.add(tube(points, r, 5), s.color, s.mood === 2 ? i / chars.length : phase, s.mood ?? 0, m);
      }
      x += wide;
    });
    return this;
  }

  build(air: Air): { mesh: Mesh; dispose(): void } {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.normals), 3));
    g.setAttribute("aColor", new BufferAttribute(new Float32Array(this.colors), 3));
    g.setAttribute("aBeat", new BufferAttribute(new Float32Array(this.beats), 2));
    g.setIndex(this.index);
    const material = new ShaderMaterial({
      vertexShader: /* glsl */ `
attribute vec3 aColor;
attribute vec2 aBeat;
uniform float uTime;
uniform sampler2D uDice;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vSight;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vNormal = normal;
  vSight = cameraPosition - world.xyz;
  float power = 1.0;
  if (aBeat.y > 2.5) {
    float t = fract(aBeat.x - uTime * 0.4);
    power = 0.3 + 1.6 * smoothstep(0.8, 1.0, t);
  } else if (aBeat.y > 1.5) {
    // Letter after letter, then all together, then dark an instant.
    float t = fract(uTime * 0.16) * 1.5;
    power = t < 1.0 ? smoothstep(aBeat.x, aBeat.x + 0.03, t) : (fract((t - 1.0) * 8.0) < 0.6 || t > 1.3 ? 1.0 : 0.12);
    if (t > 1.46) power = 0.06;
  } else if (aBeat.y > 0.5) {
    // It falters: a few dropouts in a row, now and then.
    int beat = int(floor(uTime * 11.0));
    vec4 now = texelFetch(uDice, ivec2(beat, int(aBeat.x * 64.0)) & 63, 0);
    vec4 spell = texelFetch(uDice, ivec2(int(floor(uTime * 0.45)), int(aBeat.x * 64.0) + 21) & 63, 0);
    power = spell.x < 0.22 && now.y < 0.55 ? 0.12 : 1.0;
  }
  vColor = aColor * power;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
      fragmentShader: /* glsl */ `
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vSight;
void main() {
  float heart = pow(max(dot(normalize(vNormal), normalize(vSight)), 0.0), 2.0);
  float most = max(vColor.r, max(vColor.g, vColor.b));
  vec3 col = vColor * (1.7 + 1.1 * heart) + vec3(most) * heart * 0.55;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      uniforms: { uTime: air.uniforms.uTime, uDice: air.uniforms.uDice },
    });
    const mesh = new Mesh(g, material);
    mesh.renderOrder = 1;
    return {
      mesh,
      dispose() {
        g.dispose();
        material.dispose();
      },
    };
  }
}
