/**
 * What the game lies on (PLAN-AB): under each battlefield a great mat of dyed leather, its border tooled in gold
 * (`ornament.ts`), its edge rolled and stitched; under each column of piles, a small one. The leather stays dark and dull
 * under the cards, so that they stand out; its gold catches the hearth and the candles.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  type DataTexture,
  Mesh,
  type MeshStandardMaterial,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { Bounds } from "../arena";
import type { ArenaMaterial } from "../assets";
import { tiledMaterial } from "../common/materials";
import { tooling } from "./ornament";
import { type TavernPlan, TOP } from "./plan";
import { dress, type Room } from "./room";

/** The leather's top: just under the cards. */
const TOP_OF_MAT = -0.002;
/** Its corners, its rolled edge. */
const ROUND = 0.2;
const ROLL = 0.035;

/** The leathers: ours, then the opponents'. */
const DYES = ["#1f4636", "#5a1a1e", "#1c3560", "#46285a"] as const;

/** A mat's shape: its rolled edge, ring after ring, then its top; every vertex says where it is on the mat (0 to 1). */
function matGeometry(b: Bounds): BufferGeometry {
  const SIDES = 6;
  const round = Math.min(ROUND, (b.x1 - b.x0) / 4, (b.z1 - b.z0) / 4);
  const rings = [
    { inset: 0, y: TOP, up: 0 },
    { inset: 0, y: TOP_OF_MAT - ROLL * 0.7, up: 0.25 },
    { inset: ROLL * 0.35, y: TOP_OF_MAT - ROLL * 0.2, up: 0.75 },
    { inset: ROLL, y: TOP_OF_MAT, up: 1 },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  const n = 4 * (SIDES + 1);
  // The middles of its rounded corners, counterclockwise from above, from the far right one.
  const corners = [
    [b.x1 - round, b.z0 + round],
    [b.x0 + round, b.z0 + round],
    [b.x0 + round, b.z1 - round],
    [b.x1 - round, b.z1 - round],
  ] as const;
  for (const { inset, y, up } of rings)
    corners.forEach(([x, z], q) => {
      for (let i = 0; i <= SIDES; i++) {
        const a = ((q + i / SIDES) * Math.PI) / 2;
        const [c, s] = [Math.cos(a), -Math.sin(a)];
        const flat = Math.sqrt(1 - up * up);
        positions.push(x + c * (round - inset), y, z + s * (round - inset));
        normals.push(c * flat, up, s * flat);
      }
    });
  for (let r = 0; r + 1 < rings.length; r++)
    for (let i = 0; i < n; i++) {
      const [a, c] = [r * n + i, r * n + ((i + 1) % n)];
      index.push(a, c, c + n, a, c + n, a + n);
    }
  const top = (rings.length - 1) * n;
  for (let i = 1; i + 1 < n; i++) index.push(top, top + i, top + i + 1);
  const g = new BufferGeometry();
  const count = positions.length / 3;
  const uvs = new Float32Array(count * 2);
  const at = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const [x, z] = [positions[i * 3] as number, positions[i * 3 + 2] as number];
    uvs.set([x, -z], i * 2);
    at.set([(x - b.x0) / (b.x1 - b.x0), (z - b.z0) / (b.z1 - b.z0)], i * 2);
  }
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  g.setAttribute("uv", new BufferAttribute(uvs, 2));
  g.setAttribute("aTooled", new BufferAttribute(at, 2));
  g.setIndex(index);
  return g;
}

export interface Mats {
  meshes: Mesh[];
  dispose(): void;
}

export function createMats(o: { plan: TavernPlan; material: ArenaMaterial | undefined; room: Room }): Mats {
  const { plan, room } = o;
  const maps = new Map<string, DataTexture>();
  const meshes: Mesh[] = [];
  const materials: MeshStandardMaterial[] = [];
  const lay = (b: Bounds, dye: string) => {
    const [w, d] = [b.x1 - b.x0, b.z1 - b.z0];
    if (w <= 0.2 || d <= 0.2) return;
    const key = `${w.toFixed(2)}x${d.toFixed(2)}`;
    let map = maps.get(key);
    if (!map) {
      map = tooling(w, d);
      maps.set(key, map);
    }
    const material = tiledMaterial(o.material, o.material?.tile ?? 2) as MeshStandardMaterial;
    material.envMapIntensity = 0.55;
    const uniforms = {
      uTooling: { value: map },
      uDye: { value: new Color(dye) },
      /** A texel, in the mat's share; how many units the mat is across. */
      uFine: { value: [1 / map.image.width, 1 / map.image.height] },
    };
    material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `attribute vec2 aTooled;\nvarying vec2 vTooled;\n${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvTooled = aTooled;")}`;
      shader.fragmentShader = `varying vec2 vTooled;\nuniform sampler2D uTooling;\nuniform vec3 uDye;\nuniform vec2 uFine;\n${shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          /* glsl */ `#include <color_fragment>
  vec2 mTool = texture2D(uTooling, vTooled).rg;
  vec4 mNoise = texture2D(uNoise, vPlace.xz * 0.07 + 0.37);
  // Gold leaf, worn off here and there.
  float mGold = smoothstep(0.25, 0.7, mTool.r) * smoothstep(0.24, 0.42, mNoise.g + 0.18 * texture2D(uNoise, vPlace.xz * 0.6).b);
  float mEdge = min(min(vTooled.x, 1.0 - vTooled.x) / uFine.x, min(vTooled.y, 1.0 - vTooled.y) / uFine.y) / 128.0;
  // The dye: deep, polished by hands towards the edge, uneven.
  diffuseColor.rgb = uDye * (0.7 + 0.6 * mNoise.r) * (1.0 + 0.5 * smoothstep(0.7, 0.0, mEdge));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.36, 0.18), mTool.g * smoothstep(0.2, 0.05, mEdge) * 0.8);
  diffuseColor.rgb *= 1.0 - 0.34 * mTool.g * smoothstep(0.2, 0.3, mEdge);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.47, 0.13), mGold);`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
  roughnessFactor = mix(clamp(roughnessFactor * 0.95 + 0.1 * (mNoise.g - 0.5), 0.3, 1.0), 0.34, mGold);`,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `#include <metalnessmap_fragment>
  metalnessFactor = mGold;`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          /* glsl */ `#include <normal_fragment_maps>
  {
    // The tools' relief: what is tooled lies lower than the leather around it.
    vec2 mX = texture2D(uTooling, vTooled + vec2(uFine.x * 1.5, 0.0)).rg - texture2D(uTooling, vTooled - vec2(uFine.x * 1.5, 0.0)).rg;
    vec2 mZ = texture2D(uTooling, vTooled + vec2(0.0, uFine.y * 1.5)).rg - texture2D(uTooling, vTooled - vec2(0.0, uFine.y * 1.5)).rg;
    vec3 mLean = vec3(dot(mX, vec2(0.62, 0.5)), 0.0, dot(mZ, vec2(0.62, 0.5)));
    normal = normalize(normal + (viewMatrix * vec4(mLean, 0.0)).xyz);
  }`,
        )}`;
    };
    material.customProgramCacheKey = () => "tavern-leather";
    dress(material, room, { plane: "table" });
    const mesh = new Mesh(matGeometry(b), material);
    mesh.receiveShadow = true;
    meshes.push(mesh);
    materials.push(material);
  };
  // Ours is the nearest to us.
  const near = plan.mats.reduce((best, b, i) => (b.z1 > (plan.mats[best]?.z1 ?? Number.NEGATIVE_INFINITY) ? i : best), 0);
  const order = [near, ...plan.mats.map((_, i) => i).filter((i) => i !== near)];
  order.forEach((i, n) => {
    const dye = DYES[n % DYES.length] as string;
    lay(plan.mats[i] as Bounds, dye);
    const pile = plan.piles[i];
    if (pile) lay(pile, dye);
  });
  return {
    meshes,
    dispose() {
      for (const m of meshes) m.geometry.dispose();
      for (const m of materials) m.dispose();
      for (const t of maps.values()) t.dispose();
    },
  };
}
