/**
 * The shrine's seasons (PLAN-X X3, PLAN-Z), from the real date: what each one changes. The two trees that follow the
 * season show it at its best: in winter a red plum flowering in the snow and bare branches; in spring the cherries; in
 * summer green maples, hydrangeas along the shores (and fireflies, `life.ts`); in autumn the red maples. The garden pine
 * stays green, snow on its pads in winter.
 */
import type { Season } from "../diorama";

/** The foliage atlas's tiles (`trees.ts`). */
export type Tile = "blossom" | "maple" | "leaves" | "needles" | "grass" | "plum" | "heads";

export type TreeKind = "pine" | "cherry" | "maple" | "plum";

/** What covers a pad of foliage: which cards, their colors, their size, how close together. */
export interface Foliage {
  tile: Tile;
  colors: string[];
  size: number;
  dense: number;
  /** The share of the winter's snow it holds (1 by default). */
  snow?: number;
}

export interface SeasonLook {
  pine: Foliage;
  /** The tree by the bridge, the one beyond the pine (no foliage: bare, all its twigs showing). */
  near: { kind: TreeKind; foliage: Foliage | null };
  far: { kind: TreeKind; foliage: Foliage | null };
  bush: Foliage;
  grass: string[];
  /** What falls from the sky, and how much (a share of the quality's count). */
  falling: { kind: "petal" | "leaf" | "snow"; colors: string[]; share: number } | null;
  /** Snow on what faces the sky (0: none). */
  snow: number;
}

const needles = (colors: string[]): Foliage => ({ tile: "needles", colors, size: 0.2, dense: 34 });
const leafy = (tile: Tile, colors: string[], size = 0.24, dense = 24): Foliage => ({ tile, colors, size, dense });

export const SEASONS: Record<Season, SeasonLook> = {
  spring: {
    pine: needles(["#94c476", "#a4d286", "#82b268"]),
    near: { kind: "cherry", foliage: leafy("blossom", ["#ffd9e6", "#ffc9da", "#fff0f4", "#f9b9cf"], 0.25, 30) },
    far: { kind: "cherry", foliage: leafy("blossom", ["#ffe3ec", "#ffd2e0", "#ffffff"], 0.24, 26) },
    bush: leafy("leaves", ["#6f9a48", "#7fae52", "#e58fb2", "#5d8a40"], 0.17, 26),
    grass: ["#7fae52", "#94c063", "#6a9a45"],
    falling: { kind: "petal", colors: ["#ffd3e0", "#ffc2d4", "#fbe2ea"], share: 1 },
    snow: 0,
  },
  summer: {
    pine: needles(["#84bb70", "#95ca7e", "#74a862"]),
    near: { kind: "maple", foliage: leafy("maple", ["#6aa84a", "#7cba56", "#588f40", "#8cc862"], 0.25, 26) },
    far: { kind: "maple", foliage: leafy("maple", ["#5c9a44", "#6fae50", "#4c8139"], 0.25, 24) },
    bush: leafy("heads", ["#7f9cf0", "#a78bf0", "#6fb4f5", "#c79cf2", "#e8e4ff"], 0.24, 24),
    grass: ["#5f9e46", "#70b052", "#4f8a3b"],
    falling: null,
    snow: 0,
  },
  autumn: {
    pine: needles(["#8cba70", "#9cc87e", "#7aa862"]),
    near: { kind: "maple", foliage: leafy("maple", ["#e23a22", "#f0552a", "#c4241c", "#f77a36"], 0.25, 26) },
    far: { kind: "maple", foliage: leafy("maple", ["#f2a53a", "#f7bd4c", "#e8842e", "#e05a28"], 0.25, 24) },
    bush: leafy("leaves", ["#b8682e", "#a83c22", "#8a8438", "#c98a3a"], 0.17, 26),
    grass: ["#c0a660", "#d0b870", "#a89050"],
    falling: { kind: "leaf", colors: ["#d8341e", "#ee5a28", "#f0a848", "#c8402a"], share: 0.8 },
    snow: 0,
  },
  winter: {
    pine: needles(["#3f6a45", "#4a7a4e", "#355a3c"]),
    near: { kind: "plum", foliage: { ...leafy("plum", ["#ff4f7a", "#ff7396", "#f03a64", "#ff9fb6"], 0.25, 24), snow: 0.3 } },
    far: { kind: "maple", foliage: null },
    bush: leafy("leaves", ["#4a6a48", "#56784f", "#3f5c40"], 0.17, 26),
    grass: ["#a39a7c", "#b8ae90", "#8c8468"],
    falling: { kind: "snow", colors: ["#ffffff", "#eef4ff"], share: 1.2 },
    snow: 1,
  },
};
