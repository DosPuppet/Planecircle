/**
 * What each color of magic is made of on the 3D board (PLAN-AC): its lights, its matter, the marks it leaves on the table,
 * how it flies. White is light and feathers, blue is water and ice, black is smoke and shadow, red is fire and sparks,
 * green is leaves and stems, colorless is lightning.
 */
import { Color } from "three";
import type { MarkKind } from "./marks";
import type { Shape } from "./textures";
import type { TrailKind } from "./trails";

export interface Magic {
  /** Its heart (nearly white), its color, its depths; as shown, before any brightening. */
  core: Color;
  main: Color;
  deep: Color;
  /** The mark it leaves where it strikes, and under a permanent that lands. */
  mark: MarkKind;
  /** How much that mark hides of the table. */
  cover: number;
  trail: TrailKind;
  /** What flies off: thin and fast, then slow and light. */
  sparks: Shape;
  motes: Shape;
  /** How the slow ones fall (negative: they rise), turn. */
  fall: number;
  spin: number;
  /** Its smoke or its mist: color, how much it hides; none. */
  smoke?: { color: Color; cover: number };
}

const c = (hex: string) => new Color(hex);

export const MAGIC: Record<string, Magic> = {
  W: {
    core: c("#fff8e2"),
    main: c("#ffd27a"),
    deep: c("#c47a22"),
    mark: "rays",
    cover: 0,
    trail: "light",
    sparks: "star",
    motes: "feather",
    fall: 0.5,
    spin: 1.4,
  },
  U: {
    core: c("#93d8ff"),
    main: c("#2f8dff"),
    deep: c("#1440c8"),
    mark: "ripple",
    cover: 0,
    trail: "water",
    sparks: "shard",
    motes: "drop",
    fall: 2.6,
    spin: 0.6,
    smoke: { color: c("#5c8fd0"), cover: 0.05 },
  },
  B: {
    core: c("#e6c4ff"),
    main: c("#9a4bff"),
    deep: c("#3b1670"),
    mark: "shade",
    cover: 0.85,
    trail: "shadow",
    sparks: "spark",
    motes: "glow",
    fall: -0.9,
    spin: 0,
    smoke: { color: c("#0d0616"), cover: 0.62 },
  },
  R: {
    core: c("#ffe6a8"),
    main: c("#ff6a1c"),
    deep: c("#b81c06"),
    mark: "scorch",
    cover: 0.8,
    trail: "fire",
    sparks: "spark",
    motes: "glow",
    fall: -1.1,
    spin: 0,
    smoke: { color: c("#1a100c"), cover: 0.4 },
  },
  G: {
    core: c("#e8ffa6"),
    main: c("#54d83e"),
    deep: c("#12702a"),
    mark: "growth",
    cover: 0.55,
    trail: "vine",
    sparks: "glow",
    motes: "leaf",
    fall: 0.45,
    spin: 3.4,
  },
  C: {
    core: c("#dbe9ff"),
    main: c("#8db4ee"),
    deep: c("#4c6ea6"),
    mark: "cells",
    cover: 0,
    trail: "arc",
    sparks: "spark",
    motes: "star",
    fall: 0.8,
    spin: 1,
  },
};

/** Two colors that are no mana's: blood and embers, life. */
export const BLOOD = { core: c("#ffd0a0"), main: c("#ff3b1e"), deep: c("#8c0a08") };
export const LIFE = { core: c("#f2ffd0"), main: c("#6dff9a"), deep: c("#1f9a58") };
export const GOLD = { core: c("#fff6d8"), main: c("#ffc04a"), deep: c("#a8641a") };
export const DUST = { light: c("#c8a478"), dark: c("#3a2c20") };

/** The magic of each letter (colorless for none or an unknown one), at most three. */
export function magics(letters: readonly string[] | undefined): Magic[] {
  const list = [...new Set(letters ?? [])].map((k) => MAGIC[k]).filter((m): m is Magic => !!m);
  return list.length ? list.slice(0, 3) : [MAGIC.C as Magic];
}
