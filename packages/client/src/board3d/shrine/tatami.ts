/**
 * What the game lies on (PLAN-X X2, redrawn in PLAN-Z): on each battlefield a floor of tatami without cloth borders
 * (Ryūkyū's square mats), laid with their grain turned one way then the other, so the light makes a quiet checkerboard
 * of them; around it a band of indigo brocade; under each column of piles, a black lacquer board edged with gold. Their
 * tops lie just under the cards, a mat's thickness over the deck.
 */
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  Vector2,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { Bounds } from "../arena";
import type { Joinery } from "../common/kit";
import { fractal, hash } from "../common/noise";
import { PAINTS, swept } from "./kit";
import type { Night } from "./night";
import type { ShrinePlan } from "./plan";
import { surface } from "./surface";

const SIZE = 512;
/** Units the weave covers, and its rows of rush. */
const TILE = 1.6;
const ROWS = 52;
/** The top of the mats: just under the cards. */
const TOP = -0.002;
/** The brocade's width. */
export const HEM = 0.17;

/** The rush: its color (each row its own shade, its stalks), and its relief (each row rounded). */
function weave(): { map: DataTexture; normalMap: DataTexture } {
  const color = new Uint8Array(SIZE * SIZE * 4);
  const normal = new Uint8Array(SIZE * SIZE * 4);
  const wear = fractal(SIZE, 1, 3, 5, 401);
  const fibre = fractal(SIZE, 1, 24, 3, 409);
  const row = SIZE / ROWS;
  for (let y = 0; y < SIZE; y++) {
    const r = Math.floor(y / row);
    const phase = (y + 0.5) / row - r;
    // The groove between two rows.
    const groove = Math.min(1, Math.min(phase, 1 - phase) * 5);
    const shade = 0.86 + 0.24 * hash(r, 3, 1);
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      // Stalks along the row: long streaks (the fibre noise stretched), short breaks where one ends.
      const streak = fibre[r * 9 * SIZE + ((x >> 2) % SIZE)] as number;
      const stalk = 0.88 + 0.24 * streak;
      const old = wear[i] as number;
      const v = shade * stalk * (0.55 + 0.45 * groove);
      color[i * 4] = Math.min(255, (168 - 14 * old) * v);
      color[i * 4 + 1] = Math.min(255, (158 - 20 * old) * v);
      color[i * 4 + 2] = Math.min(255, (112 - 34 * old) * v);
      color[i * 4 + 3] = 255;
      const slope = Math.cos(Math.PI * phase) * 0.8;
      const twist = ((fibre[i] as number) - 0.5) * 0.5;
      const len = Math.hypot(slope, twist, 1);
      normal[i * 4] = Math.round((twist / len) * 127.5 + 127.5);
      normal[i * 4 + 1] = Math.round((slope / len) * 127.5 + 127.5);
      normal[i * 4 + 2] = Math.round((1 / len) * 127.5 + 127.5);
      normal[i * 4 + 3] = 255;
    }
  }
  const texture = (data: Uint8Array) => {
    const t = new DataTexture(data, SIZE, SIZE, RGBAFormat, UnsignedByteType);
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  const map = texture(color);
  map.colorSpace = SRGBColorSpace;
  return { map, normalMap: texture(normal) };
}

/** The brocade: indigo silk, a gold pattern of linked rings (shippō) between two gold threads; one tile is as wide as the band. */
function brocade(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = "#23306b";
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = "rgba(255,255,255,0.05)";
  for (let y = 0; y < 128; y += 4) g.fillRect(0, y, 256, 2);
  g.save();
  g.beginPath();
  g.rect(0, 24, 256, 80);
  g.clip();
  g.strokeStyle = "#d8ac55";
  g.lineWidth = 4.5;
  // Rings of the same size, each through its neighbors' middles.
  for (let i = -1; i <= 8; i++)
    for (let j = -1; j <= 2; j++) {
      g.beginPath();
      g.arc(i * 40 + (j % 2 ? 20 : 0) + 8, 64 + j * 20, 28, 0, Math.PI * 2);
      if ((i + j) % 2 === 0) g.stroke();
    }
  g.restore();
  g.fillStyle = "#e6bd67";
  for (const y of [12, 108]) g.fillRect(0, y, 256, 8);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Quads lying flat, facing up, gathered into one geometry: each its corners, its UVs, its grain. */
class Flat {
  private positions: number[] = [];
  private uvs: number[] = [];
  private grains: number[] = [];
  private index: number[] = [];

  /** A quad from its corners (x, z), counterclockwise from above, with their UVs. */
  quad(y: number, corners: [number, number][], uvs: [number, number][], grain: number, tone: number): void {
    const base = this.positions.length / 3;
    corners.forEach(([x, z], i) => {
      this.positions.push(x, y, z);
      this.uvs.push(...(uvs[i] as [number, number]));
      this.grains.push(grain, tone);
    });
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    const n = this.positions.length / 3;
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(Array.from({ length: n }, () => [0, 1, 0]).flat()), 3));
    // The tangent frame of the relief follows the UVs (three.js derives it per pixel).
    g.setAttribute("uv", new BufferAttribute(new Float32Array(this.uvs), 2));
    g.setAttribute("aGrain", new BufferAttribute(new Float32Array(this.grains), 2));
    g.setIndex(this.index);
    return g;
  }
}

/** How many squares a battlefield is laid in, about a card's width and a half each. */
export function squares(b: Bounds): { cols: number; rows: number } {
  const w = b.x1 - b.x0 - 2 * HEM;
  const d = b.z1 - b.z0 - 2 * HEM;
  const rows = Math.max(1, Math.round(d / 1.7));
  return { rows, cols: Math.max(1, Math.round(w / (d / rows))) };
}

export interface Mats {
  meshes: Mesh[];
  dispose(): void;
}

/** The mats and the boards of the piles; their thickness and the boards' gold among the painted `works`. */
export function createMats(o: { plan: ShrinePlan; works: Joinery; night: Night }): Mats {
  const { plan, works } = o;
  const floor = new Flat();
  const hem = new Flat();
  const thick = TOP - plan.deck;
  plan.mats.forEach((b, k) => {
    const x0 = b.x0 + HEM;
    const x1 = b.x1 - HEM;
    const z0 = b.z0 + HEM;
    const z1 = b.z1 - HEM;
    const { cols, rows } = squares(b);
    const w = (x1 - x0) / cols;
    const d = (z1 - z0) / rows;
    const gap = 0.007;
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const ax = x0 + i * w + gap;
        const bx = x0 + (i + 1) * w - gap;
        const az = z0 + j * d + gap;
        const bz = z0 + (j + 1) * d - gap;
        const turned = (i + j + k) % 2 === 1;
        // Each square from its own place in the weave.
        const ou = hash(i, j, k, 5);
        const ov = hash(i, j, k, 6);
        const at = (x: number, z: number): [number, number] =>
          turned ? [z / TILE + ou, x / TILE + ov] : [x / TILE + ou, z / TILE + ov];
        floor.quad(
          TOP,
          [
            [ax, bz],
            [bx, bz],
            [bx, az],
            [ax, az],
          ],
          [at(ax, bz), at(bx, bz), at(bx, az), at(ax, az)],
          turned ? 1 : 0,
          0.92 + 0.16 * hash(i, j, k, 7),
        );
      }
    // What shows between the squares, and the mat's side.
    works.box(
      swept(PAINTS.woodDark),
      [b.x1 - b.x0 - 0.01, thick - 0.004, b.z1 - b.z0 - 0.01],
      [(b.x0 + b.x1) / 2, plan.deck + (thick - 0.004) / 2, (b.z0 + b.z1) / 2],
    );
    // The brocade, mitred at the corners.
    const v: [number, number] = [0, 1];
    const run = (p: [number, number], q: [number, number], r: [number, number], s: [number, number]) => {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) / (HEM * 2);
      const cut = HEM / (HEM * 2);
      hem.quad(
        TOP + 0.0006,
        [p, q, r, s],
        [
          [0, v[0]],
          [len, v[0]],
          [len - cut, v[1]],
          [cut, v[1]],
        ],
        0,
        1,
      );
    };
    run([b.x0, b.z1], [b.x1, b.z1], [x1, z1], [x0, z1]);
    run([b.x1, b.z1], [b.x1, b.z0], [x1, z0], [x1, z1]);
    run([b.x1, b.z0], [b.x0, b.z0], [x0, z0], [x1, z0]);
    run([b.x0, b.z0], [b.x0, b.z1], [x0, z1], [x0, z0]);
  });
  // The boards: black lacquer, a gold line inside their edge, feet in shadow.
  for (const b of plan.piles) {
    const w = b.x1 - b.x0;
    const d = b.z1 - b.z0;
    if (w <= 0 || d <= 0) continue;
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    works.box(swept(PAINTS.black), [w, 0.03, d], [cx, TOP - 0.015, cz]);
    works.box(swept(PAINTS.woodDark), [w - 0.14, thick - 0.03, d - 0.14], [cx, plan.deck + (thick - 0.03) / 2, cz]);
    const line = 0.012;
    const inset = 0.05;
    for (const [lw, ld, x, z] of [
      [w - 2 * inset, line, cx, b.z0 + inset],
      [w - 2 * inset, line, cx, b.z1 - inset],
      [line, d - 2 * inset, b.x0 + inset, cz],
      [line, d - 2 * inset, b.x1 - inset, cz],
    ] as const)
      works.box(swept(PAINTS.gold), [lw, 0.002, ld], [x, TOP + 0.0004, z]);
  }

  const { map, normalMap } = weave();
  const rush = new MeshStandardMaterial({ map, normalMap, normalScale: new Vector2(0.55, 0.55), roughness: 0.62, metalness: 0 });
  rush.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.vertexShader = `attribute vec2 aGrain;\nvarying vec2 vGrain;\n${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvGrain = aGrain;")}`;
    shader.fragmentShader = `varying vec2 vGrain;\n${shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
  // Aged, a little uneven from square to square and across each; dark enough for the cards to stand out.
  float worn = texture2D(uNoise, vPlace.xz * 0.05 + 0.2).r;
  diffuseColor.rgb *= vGrain.y * mix(vec3(1.34, 1.38, 1.08), vec3(1.66, 1.58, 1.18), worn);`,
      )
      .replace(
        "#include <lights_fragment_end>",
        /* glsl */ `#include <lights_fragment_end>
  {
    // The rush shines along its stalks: a square lights up or darkens with its grain.
    vec3 along = vGrain.x > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    vec3 view = normalize(cameraPosition * uUnit - vPlace);
    float th = dot(along, normalize(uMoonDir + view));
    float shine = pow(max(0.0, 1.0 - th * th), 24.0);
    reflectedLight.directDiffuse *= 0.86 + 0.3 * shine;
  }`,
      )}`;
  };
  rush.customProgramCacheKey = () => "shrine-tatami";
  surface(rush, o.night);
  const silkMap = brocade();
  const silk = new MeshStandardMaterial({ map: silkMap, roughness: 0.5, metalness: 0.15 });
  surface(silk, o.night);
  const meshes = [new Mesh(floor.build(), rush), new Mesh(hem.build(), silk)];
  for (const m of meshes) m.receiveShadow = true;
  return {
    meshes,
    dispose() {
      for (const m of meshes) m.geometry.dispose();
      for (const x of [map, normalMap, silkMap, rush, silk]) x.dispose();
    },
  };
}
