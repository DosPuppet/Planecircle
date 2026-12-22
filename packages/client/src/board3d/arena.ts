/**
 * The arenas of the 3D board (PLAN-W W5, PLAN-X): what `tools/arena-assets.ts` built (served on /arena/<arena>/). Pure:
 * the loaders are in `assets.ts`, what each draws with it in `diorama.ts`.
 */

/** data/arena/<arena>/manifest.json; version 0: nothing built (the plain table). */
export interface ArenaManifest {
  version: number;
  /** The diorama built in code that these materials and models dress ("tavern", "shrine", "neon"). */
  diorama?: string;
  hdri?: string;
  materials?: Record<string, { tile: number; diff?: string; nor_gl?: string; arm?: string }>;
  models?: Record<string, string>;
}

/** The rim of the table, in world units. */
export interface Bounds {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
