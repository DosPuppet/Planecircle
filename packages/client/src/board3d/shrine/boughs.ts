/**
 * The boughs over the stage (PLAN-Z), by their shadows: great trees stand around it, out of the camera's sight, and the
 * moon draws their branches on the deck, on the edges of the mats and in the mist (`moonPass`, `night.ts`, sways them).
 * Drawn once on a canvas: white where the moon shines; the middle of the battlefields left clear.
 */
import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter } from "three";
import { sequence } from "../common/noise";
import type { Season } from "../diorama";
import { BOUGHS_AT } from "./night";
import { mapleLeaf } from "./trees";

const SIZE = 1024;
/** Pixels per unit of the diorama, across. */
const SCALE = SIZE / BOUGHS_AT.w;

/** Where a bough comes in (x, z), its way (radians, 0 along +x, turning towards +z), its length, its thickness (units). */
const BOUGHS: [number, number, number, number, number][] = [
  [-13, -8.6, 0.42, 8.6, 0.3],
  [-13, -3.4, 0.05, 6.4, 0.22],
  [-6.5, -10, 1.0, 6.2, 0.2],
  [2.6, -10, 0.72, 5.4, 0.17],
  [13, -7.6, 2.62, 6.2, 0.22],
  [-13, 4.6, -0.28, 4.6, 0.16],
  [13, 3.4, 3.4, 4.4, 0.15],
];

export function boughsTexture(season: Season): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = SIZE;
  c.height = SIZE;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, SIZE, SIZE);
  // The canvas is as wide as it is high, the place is not: drawn in units across, squeezed along z.
  g.save();
  g.scale(1, BOUGHS_AT.w / BOUGHS_AT.d);
  g.lineCap = "round";
  g.lineJoin = "round";
  const r = sequence(season === "winter" ? 5 : 9);

  /** What a twig bears at a point: needles in winter (the pines keep theirs), flowers, leaves, maple leaves. */
  const bear = (x: number, y: number, way: number, size: number) => {
    if (season === "winter") {
      g.strokeStyle = "rgba(0,0,0,0.5)";
      g.lineWidth = 1.3;
      g.beginPath();
      for (let k = 0; k < 16; k++) {
        const a = way + (r() - 0.5) * 3.6;
        const l = size * (0.55 + 0.5 * r());
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      }
      g.stroke();
      return;
    }
    for (let k = 0; k < (season === "autumn" ? 3 : 6); k++) {
      const px = x + (r() - 0.5) * size * 2.2;
      const py = y + (r() - 0.5) * size * 2.2;
      const a = r() * Math.PI * 2;
      if (season === "autumn") {
        g.fillStyle = "rgba(0,0,0,0.5)";
        mapleLeaf(g, px, py, size * (0.7 + 0.5 * r()), a, "rgba(0,0,0,0.1)");
        continue;
      }
      g.fillStyle = season === "spring" ? "rgba(0,0,0,0.3)" : "rgba(0,0,0,0.42)";
      g.beginPath();
      if (season === "spring") g.arc(px, py, size * (0.28 + 0.2 * r()), 0, Math.PI * 2);
      else g.ellipse(px, py, size * 0.62, size * 0.24, a, 0, Math.PI * 2);
      g.fill();
    }
  };
  const grow = (x0: number, y0: number, way0: number, length: number, thick: number, depth: number) => {
    const steps = Math.max(3, Math.round(length / 24));
    let x = x0;
    let y = y0;
    let way = way0;
    for (let i = 0; i < steps; i++) {
      const u = i / steps;
      const nx = x + (Math.cos(way) * length) / steps;
      const ny = y + (Math.sin(way) * length) / steps;
      g.strokeStyle = "rgba(0,0,0,0.86)";
      g.lineWidth = Math.max(1.2, thick * (1 - 0.8 * u));
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      if (depth < 3 && i > 0 && r() < 0.72) {
        const side = r() < 0.5 ? -1 : 1;
        grow(
          nx,
          ny,
          way + side * (0.45 + 0.6 * r()),
          length * (0.3 + 0.3 * r()) * (1 - 0.45 * u),
          thick * (1 - 0.8 * u) * 0.62,
          depth + 1,
        );
      }
      if (depth > 0 && (u > 0.25 || depth > 1)) bear(nx, ny, way, 9 + 6 * r());
      way += (r() - 0.5) * 0.42;
      x = nx;
      y = ny;
    }
  };
  for (const [x, z, way, length, thick] of BOUGHS)
    grow((x - BOUGHS_AT.x0) * SCALE, (z - BOUGHS_AT.z0) * SCALE, way, length * SCALE, thick * SCALE, 0);
  g.restore();
  // Nothing at the edges: beyond them, the texture repeats its last pixel.
  const band = SIZE * 0.05;
  for (const [x0, y0, x1, y1] of [
    [0, 0, band, 0],
    [SIZE, 0, SIZE - band, 0],
    [0, 0, 0, band],
    [0, SIZE, 0, SIZE - band],
  ] as const) {
    const fade = g.createLinearGradient(x0, y0, x1, y1);
    fade.addColorStop(0, "rgba(255,255,255,1)");
    fade.addColorStop(0.2, "rgba(255,255,255,1)");
    fade.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = fade;
    g.fillRect(0, 0, SIZE, SIZE);
  }
  const t = new CanvasTexture(c);
  // Row by row from the far side: z along v.
  t.flipY = false;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  return t;
}
