/**
 * What the tavern is built with (PLAN-AB): furniture, ironwork, casks, pots, all painted at their vertices
 * (`common/kit.ts`) and gathered in a few meshes. What is of wood or of stone also carries the grain of the table's planks
 * or of the chimney's masonry: UVs in units of the plan, along the length of each piece.
 */
import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  LatheGeometry,
  MeshStandardMaterial,
  SphereGeometry,
  Vector2,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { Joinery, Paint, Triple } from "../common/kit";
import { hash } from "../common/noise";
import { type Dress, dress, type Room } from "./room";

/** What a surface is made of (a paint's `cover`): smooth, wood, stone, cloth or fur, embers. */
export const GRAIN = { none: 0, wood: 1, stone: 2, cloth: 3, ember: 4 } as const;

/** Units that a tile of the planks and of the masonry covers on what is built. */
const TILE = { wood: 3.2, stone: 2.4 } as const;

export const paint = (color: string, rough: number, metal = 0, glow = 0, cover = 0): Paint => ({
  color: new Color(color),
  rough,
  metal,
  glow,
  cover,
});

export const PAINTS = {
  oak: paint("#6b4022", 0.62, 0, 0, GRAIN.wood),
  darkOak: paint("#38200f", 0.55, 0, 0, GRAIN.wood),
  pine: paint("#8a5a2c", 0.7, 0, 0, GRAIN.wood),
  stone: paint("#7d7264", 0.9, 0, 0, GRAIN.stone),
  soot: paint("#17120e", 0.95, 0, 0, GRAIN.stone),
  iron: paint("#24221f", 0.5, 0.75),
  brass: paint("#c08a34", 0.3, 1),
  gold: paint("#e0a83c", 0.24, 1),
  copper: paint("#b45c30", 0.32, 1),
  pewter: paint("#8c8a84", 0.36, 0.9),
  wax: paint("#e6d3a4", 0.55),
  bone: paint("#c9b48c", 0.7),
  parchment: paint("#cdb27c", 0.85),
  black: paint("#0c0a09", 0.6),
} satisfies Record<string, Paint>;

/** A paint of another color. */
export const tinted = (p: Paint, color: string): Paint => ({ ...p, color: new Color(color) });
export const lit = (color: string, glow: number): Paint => paint(color, 0.6, 0, glow);
export const cloth = (color: string): Paint => paint(color, 0.92, 0, 0, GRAIN.cloth);

/** The grain of a shape on its longest side: UVs from its corners' places, each piece from its own place in the tile. */
function grained(g: BufferGeometry, size: Triple, tile: number, seed: number): BufferGeometry {
  const at = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const uv = new Float32Array(at.count * 2);
  const long = size[0] >= size[1] && size[0] >= size[2] ? 0 : size[1] >= size[2] ? 1 : 2;
  const [ou, ov] = [hash(seed, 1, 2, 9), hash(seed, 2, 2, 9)];
  for (let i = 0; i < at.count; i++) {
    const p = [at.getX(i), at.getY(i), at.getZ(i)] as const;
    const f = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))] as const;
    const face = f[0] > f[1] && f[0] > f[2] ? 0 : f[1] > f[2] ? 1 : 2;
    // Along the grain; an end shows the grain across.
    const a = face === long ? (long + 1) % 3 : long;
    const b = 3 - a - face;
    uv[i * 2] = (p[a] as number) / tile + ou;
    uv[i * 2 + 1] = (p[b] as number) / tile + ov;
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  return g;
}

let piece = 0;
/** The pieces built from now on take the same places in their tiles as last time (the same hall every time). */
export function sameGrain(): void {
  piece = 0;
}

/** A box of wood or of stone, its edges softened a little when `bevel` is given. */
export function block(w: Joinery, p: Paint, size: Triple, at: Triple, turn?: Triple): void {
  w.add(p, grained(new BoxGeometry(...size), size, p.cover === GRAIN.stone ? TILE.stone : TILE.wood, piece++), at, turn);
}

/** A round post, a leg, a log: its grain along its height. */
export function post(
  w: Joinery,
  p: Paint,
  top: number,
  foot: number,
  height: number,
  at: Triple,
  turn?: Triple,
  sides = 8,
): void {
  const g = new CylinderGeometry(top, foot, height, sides);
  const uv = g.getAttribute("uv");
  const [ou, ov] = [hash(piece, 1, 3, 9), hash(piece++, 2, 3, 9)];
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (uv.getY(i) * height) / TILE.wood + ou, (uv.getX(i) * (top + foot) * Math.PI) / TILE.wood + ov);
  w.add(p, g, at, turn);
}

/** Something turned on a lathe: its profile from the bottom up (radius, height). */
export function turned(
  w: Joinery,
  p: Paint,
  profile: [number, number][],
  at: Triple,
  sides = 12,
  turn?: Triple,
  scale?: Triple,
): void {
  const g = new LatheGeometry(
    profile.map(([r, y]) => new Vector2(Math.max(r, 1e-4), y)),
    sides,
  );
  if (p.cover === GRAIN.wood) {
    const pos = g.getAttribute("position");
    const uv = g.getAttribute("uv");
    const [ou, ov] = [hash(piece, 1, 4, 9), hash(piece++, 2, 4, 9)];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getY(i) / TILE.wood + ou, uv.getX(i) * 0.4 + ov);
  }
  w.add(p, g, at, turn ?? [0, 0, 0], scale);
}

/** A round top of boards, facing up. */
export function disc(w: Joinery, p: Paint, r: number, at: Triple, sides = 20): void {
  const g = new CircleGeometry(r, sides);
  const pos = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  const [ou, ov] = [hash(piece, 1, 5, 9), hash(piece++, 2, 5, 9)];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / TILE.wood + ou, pos.getY(i) / TILE.wood + ov);
  w.add(p, g, at, [-Math.PI / 2, 0, 0]);
}

export function ball(w: Joinery, p: Paint, r: number, at: Triple, scale?: Triple, turn?: Triple, sides = 10): void {
  w.add(p, new SphereGeometry(r, sides, Math.max(5, Math.round(sides * 0.7))), at, turn ?? [0, 0, 0], scale);
}

/** A cask on its side or standing: staves, hoops, its two heads. */
export function cask(w: Joinery, r: number, long: number, at: Triple, turn?: Triple): void {
  const h = long / 2;
  const bulge = (y: number) => r * (1 - 0.2 * (y / h) ** 2);
  const body: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const y = -h + (i / 8) * long;
    body.push([bulge(y), y]);
  }
  turned(w, PAINTS.oak, body, at, 16, turn);
  const inner = bulge(h) * 0.94;
  for (const s of [-1, 1]) {
    const lid: [number, number][] = [
      [0, s * (h - 0.03)],
      [inner, s * (h - 0.03)],
    ];
    turned(w, PAINTS.darkOak, s > 0 ? lid.reverse() : lid, at, 16, turn);
  }
  for (const y of [-0.86, -0.36, 0.36, 0.86]) {
    const b = y * h;
    const t = 0.035 * long;
    turned(
      w,
      PAINTS.iron,
      [
        [bulge(b - t) + 0.004, b - t],
        [bulge(b - t) + 0.016, b - t],
        [bulge(b + t) + 0.016, b + t],
        [bulge(b + t) + 0.004, b + t],
      ],
      at,
      16,
      turn,
    );
  }
}

/** A tankard, `size` its height: staves and hoops, a handle, foam. */
export function tankard(w: Joinery, at: Triple, size = 0.17, turn = 0, metal = false): void {
  const r = size * 0.36;
  const p = metal ? PAINTS.pewter : PAINTS.oak;
  turned(
    w,
    p,
    [
      [0, 0],
      [r * 1.1, 0],
      [r, size],
      [r * 0.84, size],
      [r * 0.84, size * 0.9],
      [0, size * 0.9],
    ],
    at,
    9,
  );
  ball(w, paint("#bfa878", 0.85), r * 0.84, [at[0], at[1] + size * 0.92, at[2]], [1, 0.4, 1], undefined, 7);
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  w.box(p, [size * 0.09, size * 0.5, size * 0.12], [at[0] + c * r * 1.7, at[1] + size * 0.5, at[2] - s * r * 1.7], [0, turn, 0]);
  for (const y of [0.28, 0.74])
    w.box(
      p,
      [size * 0.28, size * 0.1, size * 0.12],
      [at[0] + c * r * 1.35, at[1] + size * y, at[2] - s * r * 1.35],
      [0, turn, 0],
    );
}

/** The painted works' material: the grain of wood, of stone or of cloth over the paint, embers that glow and dull. */
export function works(room: Room, o: Dress = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: 0.9 });
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.vertexShader = `attribute vec4 aFinish;\nvarying vec4 vFinish;\nvarying vec2 vGrain;\n${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvFinish = aFinish;\nvGrain = uv;")}`;
    shader.fragmentShader = `varying vec4 vFinish;\nvarying vec2 vGrain;\nuniform sampler2D uWood;\nuniform sampler2D uStone;\n${shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
  // Its grain, as light and dark over the paint (each map counted against its own mean).
  vec3 gWood = texture2D(uWood, vGrain).rgb;
  vec3 gStone = texture2D(uStone, vGrain).rgb;
  float gCloth = texture2D(uNoise, vGrain * 3.0 + vPlace.xy * 1.3).b;
  float kind = vFinish.w;
  float gain = 1.0;
  if (kind > 0.5 && kind < 1.5) {
    gain = 0.2 + 0.8 * dot(gWood, vec3(5.8, 2.6, 0.0));
  } else if (kind > 1.5 && kind < 2.5) {
    diffuseColor.rgb *= gStone / vec3(0.188, 0.137, 0.085);
  } else if (kind > 2.5 && kind < 3.5) {
    gain = 0.72 + 0.56 * gCloth;
  } else if (kind > 3.5) {
    // Charred: the embers' color is only what they shine.
    diffuseColor.rgb = vec3(0.02, 0.015, 0.012) * (0.4 + 1.4 * gCloth);
  }
  diffuseColor.rgb *= gain;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "float roughnessFactor = clamp(vFinish.x + (kind > 0.5 && kind < 1.5 ? (0.9 - gain) * 0.35 : 0.0), 0.05, 1.0);",
      )
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vFinish.y;")
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `{
    float glow = vFinish.z;
    if (kind > 3.5) {
      // Embers: veins that brighten and dull, slowly, each at its own time.
      float n = texture2D(uNoise, vPlace.xz * 0.55 + vec2(vPlace.y * 0.4, uTime * 0.012)).g;
      float breath = texture2D(uNoise, vPlace.zx * 0.21 + uTime * 0.035).r;
      glow *= pow(smoothstep(0.34, 0.72, n), 1.6) * (0.35 + 1.5 * breath);
    }
    totalEmissiveRadiance += vColor.rgb * glow;
  }`,
      )}`;
  };
  m.customProgramCacheKey = () => "tavern-works";
  return dress(m, room, o);
}
