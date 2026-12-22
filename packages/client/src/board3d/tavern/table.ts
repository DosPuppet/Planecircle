/**
 * The tavern's great table (PLAN-AB): a field of old oak planks, its two ends and its long rails framing it, waxed; a
 * brass thread set in the wood around the battlefields; iron at its corners, a moulding around it. It lies in the light:
 * the hearth rakes across it, the high windows throw their lozenges on it, every candle has its pool.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  type MeshStandardMaterial,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { ArenaMaterial } from "../assets";
import type { Joinery } from "../common/kit";
import { tiledMaterial } from "../common/materials";
import { ball, block, PAINTS, turned } from "./kit";
import { FLOOR, type TavernPlan, TOP } from "./plan";
import { dress, type Room } from "./room";

/** The frame's boards: across the ends, along the far and near sides. */
const END = 0.5;
const RAIL = 0.42;
/** How thick the top is. */
const THICK = 0.3;

/** Boards lying flat: each its corners, its grain along x or along z. */
class Boards {
  private positions: number[] = [];
  private uvs: number[] = [];
  private sides: number[] = [];
  private index: number[] = [];

  lay(x0: number, z0: number, x1: number, z1: number, along: "x" | "z", shift: number): void {
    const base = this.positions.length / 3;
    const [hx, hz] = [(x1 - x0) / 2, (z1 - z0) / 2];
    for (const [x, z] of [
      [x0, z1],
      [x1, z1],
      [x1, z0],
      [x0, z0],
    ] as const) {
      this.positions.push(x, TOP, z);
      this.uvs.push(...(along === "x" ? [x, -z + shift] : [z, x + shift]));
      this.sides.push(x - (x0 + x1) / 2, z - (z0 + z1) / 2, hx, hz);
    }
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    const n = this.positions.length / 3;
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(Array.from({ length: n }, () => [0, 1, 0]).flat()), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(this.uvs), 2));
    g.setAttribute("aSides", new BufferAttribute(new Float32Array(this.sides), 4));
    g.setIndex(this.index);
    return g;
  }
}

export interface Table {
  mesh: Mesh;
  dispose(): void;
}

export function createTable(o: { plan: TavernPlan; works: Joinery; material: ArenaMaterial | undefined; room: Room }): Table {
  const { plan, works } = o;
  const { table: t, rim } = plan;
  const boards = new Boards();
  boards.lay(t.x0 + END, t.z0 + RAIL, t.x1 - END, t.z1 - RAIL, "x", 0);
  boards.lay(t.x0, t.z0, t.x0 + END, t.z1, "z", 3.1);
  boards.lay(t.x1 - END, t.z0, t.x1, t.z1, "z", 7.7);
  boards.lay(t.x0 + END, t.z0, t.x1 - END, t.z0 + RAIL, "x", 1.2);
  boards.lay(t.x0 + END, t.z1 - RAIL, t.x1 - END, t.z1, "x", 4.6);
  const material = tiledMaterial(o.material, o.material?.tile ?? 10) as MeshStandardMaterial;
  material.envMapIntensity = 0.8;
  const line = { uLine: { value: new Vector4(rim.x0 - 0.1, rim.z0 - 0.16, rim.x1 + 0.1, rim.z1 + 0.1) } };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, line);
    shader.vertexShader = `attribute vec4 aSides;\nvarying vec4 vSides;\n${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvSides = aSides;")}`;
    shader.fragmentShader = `varying vec4 vSides;\nuniform vec4 uLine;\n${shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
  // Wax and years: darker in places, and along the joints of its boards.
  vec4 tNoise = texture2D(uNoise, vPlace.xz * 0.043);
  vec2 tIn = vSides.zw - abs(vSides.xy);
  float tJoint = smoothstep(0.0, 0.05, min(tIn.x, tIn.y));
  float tOld = 0.62 + 0.76 * smoothstep(0.3, 0.75, tNoise.r);
  // (Less red than the map: seasoned oak.)
  float tGrey = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
  diffuseColor.rgb = mix(vec3(tGrey) * vec3(1.55, 0.98, 0.55), diffuseColor.rgb, 0.42) * 1.25 * tOld * mix(0.22, 1.0, tJoint);
  // The brass thread: a double line, its corners cut in a step.
  vec2 tMid = 0.5 * (uLine.xy + uLine.zw);
  vec2 tQ = abs(vPlace.xz - tMid) - 0.5 * (uLine.zw - uLine.xy);
  vec2 tC = tQ + 0.36;
  float tBox = max(tQ.x, tQ.y);
  float tStep = max(tBox, min(tC.x, tC.y));
  float tPx = fwidth(tBox) + 1e-4;
  float tBrass = smoothstep(tPx, 0.0, abs(tStep) - 0.021) + smoothstep(tPx, 0.0, abs(tStep + 0.075) - 0.007);
  // A stud in each step.
  vec2 tStud = tQ + 0.17;
  tBrass = max(tBrass, smoothstep(tPx, 0.0, length(tStud) - 0.055));
  tBrass = clamp(tBrass, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.36, 0.1) * (0.75 + 0.5 * tNoise.b), tBrass);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
  roughnessFactor = mix(clamp(roughnessFactor * 0.78 + (tNoise.g - 0.5) * 0.25, 0.2, 1.0), 0.32, tBrass);`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
  metalnessFactor = tBrass;`,
      )}`;
  };
  material.customProgramCacheKey = () => "tavern-table";
  dress(material, o.room, { plane: "table" });
  const mesh = new Mesh(boards.build(), material);
  mesh.receiveShadow = true;

  // Its edge: a lip, a frieze studded with brass, a second lip; the trestles under it.
  const [cx, cz] = [(t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2];
  const [w, d] = [t.x1 - t.x0, t.z1 - t.z0];
  for (const [grow, y, h, p] of [
    [0.05, TOP - 0.045, 0.09, PAINTS.oak],
    [-0.02, TOP - 0.15, 0.13, PAINTS.darkOak],
    [0.03, TOP - THICK + 0.04, 0.08, PAINTS.oak],
  ] as const) {
    const g = grow * 2;
    for (const s of [-1, 1]) {
      block(works, p, [w + g, h, 0.12], [cx, y, cz + s * (d / 2 + grow - 0.06)]);
      block(works, p, [0.12, h, d + g - 0.24], [cx + s * (w / 2 + grow - 0.06), y, cz]);
    }
  }
  const studs = Math.round(w / 0.62);
  for (let i = 0; i <= studs; i++)
    ball(works, PAINTS.brass, 0.028, [t.x0 + 0.2 + (i / studs) * (w - 0.4), TOP - 0.15, t.z1 - 0.03], [1, 1, 0.6], undefined, 6);
  for (const sx of [-1, 1])
    for (const sz of [-1, 0, 1]) {
      const [x, z] = [cx + sx * (w / 2 - 0.9), cz + sz * (d / 2 - 0.9)];
      turned(
        works,
        PAINTS.darkOak,
        [
          [0.3, FLOOR],
          [0.32, FLOOR + 0.1],
          [0.16, FLOOR + 0.18],
          [0.24, FLOOR + 0.36],
          [0.18, TOP - THICK],
        ],
        [x, 0, z],
        10,
      );
    }
  // What the works' boxes leave open under the top (the floor's shadows are thrown by it).
  block(works, PAINTS.darkOak, [w - 0.2, 0.05, d - 0.2], [cx, TOP - 0.09, cz]);

  // Iron at the corners, riveted.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const [x, z] = [sx < 0 ? t.x0 : t.x1, sz < 0 ? t.z0 : t.z1];
      works.box(PAINTS.iron, [0.86, 0.018, 0.17], [x - sx * 0.41, TOP + 0.007, z - sz * 0.075]);
      works.box(PAINTS.iron, [0.17, 0.018, 0.86], [x - sx * 0.075, TOP + 0.0075, z - sz * 0.41]);
      works.box(PAINTS.iron, [0.9, 0.2, 0.02], [x - sx * 0.4, TOP - 0.08, z + sz * 0.055]);
      works.box(PAINTS.iron, [0.02, 0.2, 0.9], [x + sx * 0.055, TOP - 0.08, z - sz * 0.4]);
      for (const at of [0.08, 0.42, 0.76]) {
        ball(works, PAINTS.brass, 0.032, [x - sx * at, TOP + 0.016, z - sz * 0.075], [1, 0.5, 1], undefined, 7);
        if (at > 0.1) ball(works, PAINTS.brass, 0.032, [x - sx * 0.075, TOP + 0.016, z - sz * at], [1, 0.5, 1], undefined, 7);
      }
    }
  return {
    mesh,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
