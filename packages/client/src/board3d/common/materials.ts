/** Materials of the dioramas made from the arena's textures (`tools/arena-assets.json`). */
import { MeshStandardMaterial, RepeatWrapping, type Texture } from "three";
import type { ArenaMaterial } from "../assets";

/** A copy of a tiled map: the arena's textures are shared, each use sets its own repeat. */
export function tiled(t: Texture | undefined, repeat: number): Texture | null {
  if (!t) return null;
  const c = t.clone();
  c.wrapS = RepeatWrapping;
  c.wrapT = RepeatWrapping;
  c.repeat.set(repeat, repeat);
  c.channel = 0;
  return c;
}

/** A material from one of the arena's (UVs in world units, one tile every `tile`); its copies of the maps go with it. */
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
  const maps = [mat.map, mat.normalMap, arm];
  mat.addEventListener("dispose", () => {
    for (const map of maps) map?.dispose();
  });
  return mat;
}
