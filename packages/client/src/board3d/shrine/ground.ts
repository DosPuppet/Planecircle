/**
 * The shrine's land (PLAN-X X1, redrawn in PLAN-Z): the headland, the pagoda's island and the islets rising from the bay
 * (the plan's heights), their sand blending into mossy ground, wet along the water; mossy stones along the shores (Poly
 * Haven models, instanced). The seabed is not drawn: the water is dark over it.
 */
import {
  type Box3,
  BufferAttribute,
  BufferGeometry,
  Euler,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  type Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  ShaderChunk,
  type Texture,
  Mesh as ThreeMesh,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { ArenaMaterial } from "../assets";
import { merged } from "./kit";
import type { Night } from "./night";
import { hash } from "./noise";
import { type Mound, noise, type ShrinePlan, type Spot } from "./plan";
import { surface } from "./surface";

/** A copy of a tiled map: the arena's textures are shared, each use sets its own repeat. */
function tiled(t: Texture | undefined, repeat: number): Texture | null {
  if (!t) return null;
  const c = t.clone();
  c.wrapS = RepeatWrapping;
  c.wrapT = RepeatWrapping;
  c.repeat.set(repeat, repeat);
  c.channel = 0;
  return c;
}

/** A material from one of the arena's (UVs in world units, one tile every `tile`). */
export function tiledMaterial(m: ArenaMaterial | undefined, tile: number, color = "#ffffff"): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ color, roughness: 1, metalness: 0 });
  if (!m) return mat;
  mat.map = tiled(m.map, 1 / tile);
  mat.normalMap = tiled(m.normalMap, 1 / tile);
  const arm = tiled(m.arm, 1 / tile);
  mat.aoMap = arm;
  mat.roughnessMap = arm;
  mat.metalnessMap = arm;
  mat.metalness = 1;
  return mat;
}

/**
 * The land's material: `base` (sand) where the vertex attribute `aSplat` is 0, `over` (forest ground, tiled every
 * `overTile`) where it is 1, moss on what is flat.
 */
function splatMaterial(base: ArenaMaterial | undefined, over: ArenaMaterial | undefined, baseTile: number, overTile: number) {
  const mat = tiledMaterial(base, baseTile);
  if (!base || !over) return mat;
  const uniforms = {
    uOverMap: { value: over.map ?? null },
    uOverNormal: { value: over.normalMap ?? null },
    uOverArm: { value: over.arm ?? null },
    uOverScale: { value: baseTile / overTile },
  };
  for (const t of [over.map, over.normalMap, over.arm]) {
    if (!t) continue;
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
  }
  const mixed = (sampler: string, uv: string, over: string) =>
    `mix(texture2D( ${sampler}, ${uv} ), texture2D( ${over}, ${uv} * uOverScale ), vSplat)`;
  mat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute float aSplat;\nvarying float vSplat;\n${shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvSplat = aSplat;",
    )}`;
    shader.fragmentShader = `uniform sampler2D uOverMap;\nuniform sampler2D uOverNormal;\nuniform sampler2D uOverArm;\nuniform float uOverScale;\nvarying float vSplat;\n${shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        ShaderChunk.map_fragment.replace("texture2D( map, vMapUv )", mixed("map", "vMapUv", "uOverMap")),
      )
      .replace(
        "#include <roughnessmap_fragment>",
        ShaderChunk.roughnessmap_fragment.replace(
          "texture2D( roughnessMap, vRoughnessMapUv )",
          mixed("roughnessMap", "vRoughnessMapUv", "uOverArm"),
        ),
      )
      .replace(
        "#include <metalnessmap_fragment>",
        ShaderChunk.metalnessmap_fragment.replace(
          "texture2D( metalnessMap, vMetalnessMapUv )",
          mixed("metalnessMap", "vMetalnessMapUv", "uOverArm"),
        ),
      )
      .replace(
        "#include <aomap_fragment>",
        ShaderChunk.aomap_fragment.replace("texture2D( aoMap, vAoMapUv )", mixed("aoMap", "vAoMapUv", "uOverArm")),
      )
      .replace(
        "#include <normal_fragment_maps>",
        ShaderChunk.normal_fragment_maps.replace(
          "vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;",
          `vec3 mapN = ${mixed("normalMap", "vNormalMapUv", "uOverNormal")}.xyz * 2.0 - 1.0;`,
        ),
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
  // Moss on the ground's flat parts, in patches.
  float gMoss = smoothstep(0.42, 0.62, texture2D(uNoise, vPlace.xz * 0.17).g) * vSplat;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.095, 0.03) * (0.6 + 0.9 * texture2D(uNoise, vPlace.xz * 1.3).b), gMoss * 0.8);`,
      )}`;
  };
  mat.customProgramCacheKey = () => "shrine-land";
  return mat;
}

/** A stone at the waterline: a circle at the water's level, for the rings around it. */
export interface Stone extends Spot {
  r: number;
}

export interface Ground {
  group: Group;
  /** The stones standing in the water. */
  stones: Stone[];
  dispose(): void;
}

/** Where the land lies deeper than this under the water, it is not drawn: nothing shows of it. */
const DEEP = 1.02;

/** One piece of land: its heights on a grid (`cells` per unit), its drowned parts left out. */
function land(plan: ShrinePlan, m: Mound, cells: number): BufferGeometry {
  const margin = m.shore + 0.7;
  const w = 2 * (m.rx + margin);
  const d = 2 * (m.rz + margin);
  const g = new PlaneGeometry(w, d, Math.max(4, Math.round(w * cells)), Math.max(4, Math.round(d * cells)));
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute("position") as BufferAttribute;
  const uv = g.getAttribute("uv") as BufferAttribute;
  const splat = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + m.x;
    const z = pos.getZ(i) + m.z;
    const y = plan.height(x, z);
    pos.setXYZ(i, x, y, z);
    uv.setXY(i, x, -z);
    // Sand up the shore, then the ground, the border uneven.
    splat[i] = Math.min(1, Math.max(0, (y + 0.22 * (noise(x * 1.7, z * 1.7) - 0.5) - (plan.level + 0.12)) / 0.2));
  }
  g.setAttribute("aSplat", new BufferAttribute(splat, 1));
  g.computeVertexNormals();
  const index = g.getIndex() as BufferAttribute;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (Math.max(...t.map((k) => pos.getY(k))) > plan.level - DEEP) kept.push(...t);
  }
  g.setIndex(kept);
  return g;
}

export function createGround(o: {
  plan: ShrinePlan;
  materials: Record<string, ArenaMaterial>;
  models: Map<string, Object3D>;
  night: Night;
  snow: number;
  /** Grid cells per unit. */
  detail: number;
}): Ground {
  const { plan, night, snow } = o;
  const group = new Group();
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x);
    return x;
  };
  const { headland, island, spit, islets } = plan.mounds;
  const mat = own(surface(splatMaterial(o.materials.sand, o.materials.ground, 3, 3.2), night, { snow, wet: true }));
  const terrain = new ThreeMesh(own(merged([headland, island, spit, ...islets].map((m) => land(plan, m, o.detail)))), mat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // Mossy boulders along the shores: a few models, instanced.
  const spots: { x: number; z: number; size: number; turn: number }[] = [];
  const ring = (m: Mound, n: number, size: number, seed: number, skip: (a: number) => boolean = () => false) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.7 * hash(i, seed)) / n) * Math.PI * 2;
      if (skip(a)) continue;
      const out = 0.92 + 0.22 * hash(i, seed, 1);
      spots.push({
        x: m.x + Math.cos(a) * (m.rx * out + m.shore * 0.35),
        z: m.z + Math.sin(a) * (m.rz * out + m.shore * 0.35),
        size: size * (0.55 + 0.9 * hash(i, seed, 2)),
        turn: hash(i, seed, 3) * Math.PI * 2,
      });
    }
  };
  ring(headland, 15, 0.62, 3);
  // The island's shore left open where the bridge lands.
  ring(island, 14, 0.56, 5, (a) => Math.abs(a - Math.PI) < 0.35);
  ring(spit, 9, 0.46, 6);
  for (const [i, m] of islets.entries()) ring(m, 6, 0.34, 7 + i);
  spots.push(
    { x: plan.torii.x - 1.9, z: plan.torii.z - 1.3, size: 0.8, turn: 1 },
    { x: plan.torii.x - 1.3, z: plan.torii.z - 1.8, size: 0.45, turn: 2.2 },
    { x: plan.pagoda.x + 1.6, z: plan.pagoda.z - 3.7, size: 0.7, turn: 0.4 },
    { x: plan.stage.x1 + 0.9, z: plan.stage.z0 + 9.3, size: 0.5, turn: 2 },
    { x: plan.stage.x0 - 1.0, z: plan.stage.z0 + 10.2, size: 0.55, turn: 4 },
  );
  const stones: Stone[] = [];
  const boulders = BOULDERS.map(([id, name]) => ({ name, model: o.models.get(id) })).filter((b) => b.model);
  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const skins = new Map<Material, MeshStandardMaterial>();
  boulders.forEach(({ name, model }, k) => {
    const mine = spots.filter((_, i) => i % boulders.length === k);
    const { geometry, material } = oneMesh(model as Object3D, name);
    own(geometry);
    let skin = skins.get(material);
    if (!skin) {
      skin = own(surface(material.clone(), night, { snow, wet: true }));
      skins.set(material, skin);
    }
    const mesh = own(new InstancedMesh(geometry, skin, mine.length));
    mine.forEach((s, i) => {
      const ground = Math.max(plan.height(s.x, s.z), plan.level - 0.3 * s.size);
      const y = ground - s.size * 0.14;
      q.setFromEuler(e.set((hash(i, k, 4) - 0.5) * 0.4, s.turn, (hash(i, k, 5) - 0.5) * 0.4));
      mesh.setMatrixAt(
        i,
        m.compose(new Vector3(s.x, y, s.z), q, new Vector3(s.size, s.size * (0.85 + 0.4 * hash(i, k, 6)), s.size)),
      );
      if (y < plan.level && y + s.size * 0.4 > plan.level) stones.push({ x: s.x, z: s.z, r: s.size * 0.4 });
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  });
  return {
    group,
    stones,
    dispose() {
      for (const x of owned) x.dispose();
      for (const t of [mat.map, mat.normalMap, mat.aoMap]) t?.dispose();
    },
  };
}

/** The boulders: a model of the arena, one of its stones. */
const BOULDERS: [string, string][] = [
  ["rock_moss_set_01", "rock04"],
  ["rock_moss_set_02", "rock11"],
  ["rock_moss_set_01", "rock06"],
  ["rock_moss_set_02", "rock13"],
];

/**
 * One mesh of a model (whose name ends with `name`): its geometry one unit wide standing on y = 0, and its material
 * (the arena's: copy it).
 */
function oneMesh(model: Object3D, name: string): { geometry: BufferGeometry; material: MeshStandardMaterial } {
  let found: Mesh | null = null;
  model.updateMatrixWorld(true);
  model.traverse((c) => {
    if ((c as Mesh).isMesh && (!found || c.name.endsWith(name))) found = c as Mesh;
  });
  const mesh = found as unknown as Mesh;
  const source = mesh.geometry;
  // Its attributes as plain floats (the files' are packed): they are moved into place here.
  const geometry = new BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    const a = source.getAttribute(name);
    if (!a) continue;
    const data = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) data[i * a.itemSize + k] = a.getComponent(i, k);
    geometry.setAttribute(name, new BufferAttribute(data, a.itemSize));
  }
  geometry.setIndex(source.getIndex()?.clone() ?? null);
  geometry.applyMatrix4(mesh.matrixWorld);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox as Box3;
  const size = box.getSize(new Vector3());
  const s = 1 / Math.max(size.x, size.z, 1e-6);
  geometry.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  geometry.scale(s, s, s);
  return { geometry, material: ([] as Material[]).concat(mesh.material)[0] as MeshStandardMaterial };
}
