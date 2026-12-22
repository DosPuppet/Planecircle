/**
 * What floats on the bay by the season (PLAN-Z), a picture tiled over the water that gathers along the shores and around
 * the posts (`water.ts`): thin plates of ice in winter; petals in spring, rafts of them (hana-ikada); lotus leaves and
 * their flowers in summer; maple leaves in autumn. Drawn once on a canvas.
 */
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { sequence } from "../common/noise";
import type { Season } from "../diorama";
import { mapleLeaf } from "./trees";
import type { Floating } from "./water";

const SIZE = 1024;

/** Draws `shape` at a point, again across the edges it crosses (no seam); `r`: how far it reaches. */
type Stamp = (x: number, y: number, r: number, shape: () => void) => void;

const DRAW: Record<Season, (g: CanvasRenderingContext2D, rand: () => number, at: Stamp) => void> = {
  winter(g, rand, at) {
    // Plates broken from one sheet: cells of a jittered grid, each shrunk from its neighbors, frosted at the edge.
    const n = 9;
    const step = SIZE / n;
    const corner = Array.from({ length: n * n }, () => [0.16 + 0.68 * rand(), 0.16 + 0.68 * rand()] as const);
    const point = (i: number, j: number): [number, number] => {
      const [u, v] = corner[(((j % n) + n) % n) * n + (((i % n) + n) % n)] as readonly [number, number];
      return [(i + u) * step, (j + v) * step];
    };
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const p = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)];
        const cx = p.reduce((s, q) => s + q[0], 0) / 4;
        const cy = p.reduce((s, q) => s + q[1], 0) / 4;
        const gap = 0.86 + 0.09 * rand();
        const cloudy = 0.34 + 0.4 * rand();
        const nicks = Array.from({ length: 12 }, () => 0.93 + 0.1 * rand());
        const crack = rand() * Math.PI;
        at(cx, cy, step * 1.3, () => {
          g.beginPath();
          for (let k = 0; k < 4; k++) {
            const a = p[k] as [number, number];
            const b = p[(k + 1) % 4] as [number, number];
            for (let s = 0; s < 3; s++) {
              const w = (nicks[k * 3 + s] as number) * gap;
              g.lineTo((a[0] + ((b[0] - a[0]) * s) / 3 - cx) * w, (a[1] + ((b[1] - a[1]) * s) / 3 - cy) * w);
            }
          }
          g.closePath();
          const fill = g.createRadialGradient(0, 0, 0, 0, 0, step * 0.75);
          fill.addColorStop(0, `rgba(120,150,185,${cloudy * 0.75})`);
          fill.addColorStop(1, `rgba(196,214,236,${cloudy + 0.2})`);
          g.fillStyle = fill;
          g.fill();
          g.lineJoin = "round";
          g.strokeStyle = "rgba(236,244,255,0.85)";
          g.lineWidth = 5;
          g.stroke();
          g.strokeStyle = "rgba(230,240,255,0.35)";
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(-Math.cos(crack) * step * 0.4, -Math.sin(crack) * step * 0.4);
          g.lineTo(Math.cos(crack + 0.7) * step * 0.06, Math.sin(crack) * step * 0.05);
          g.lineTo(Math.cos(crack + 0.2) * step * 0.42, Math.sin(crack + 0.2) * step * 0.42);
          g.stroke();
        });
      }
    // Powder snow lying on some of them.
    for (let i = 0; i < 150; i++) {
      const r = 14 + 46 * rand();
      at(rand() * SIZE, rand() * SIZE, r, () => {
        const snow = g.createRadialGradient(0, 0, 0, 0, 0, r);
        snow.addColorStop(0, "rgba(240,246,255,0.4)");
        snow.addColorStop(1, "rgba(240,246,255,0)");
        g.fillStyle = snow;
        g.fillRect(-r, -r, 2 * r, 2 * r);
      });
    }
  },
  spring(g, rand, at) {
    const pinks = ["#ffd7e4", "#ffc4d6", "#fff0f5", "#f7adc4", "#ffe4ec"];
    for (let i = 0; i < 2600; i++) {
      const s = 8 + 6 * rand();
      const turn = rand() * Math.PI * 2;
      const flat = 0.55 + 0.4 * rand();
      const color = pinks[Math.floor(rand() * pinks.length)] as string;
      at(rand() * SIZE, rand() * SIZE, s * 1.2, () => {
        g.rotate(turn);
        g.fillStyle = color;
        g.beginPath();
        g.ellipse(0, 0, s, s * flat, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "rgba(200,90,130,0.35)";
        g.beginPath();
        g.ellipse(-s * 0.7, 0, s * 0.3, s * 0.2, 0, 0, Math.PI * 2);
        g.fill();
      });
    }
  },
  summer(g, rand, at) {
    const greens = ["#4f8a4a", "#5d9a50", "#3f763f", "#6aa656"];
    const pads = Array.from({ length: 70 }, () => ({
      x: rand() * SIZE,
      y: rand() * SIZE,
      s: 34 + 42 * rand(),
      turn: rand() * 6.28,
    }));
    for (const [i, p] of pads.entries()) {
      const color = greens[i % greens.length] as string;
      at(p.x, p.y, p.s * 1.1, () => {
        g.rotate(p.turn);
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(0, 0, p.s, 0.16, Math.PI * 2 - 0.16);
        g.closePath();
        g.fill();
        g.strokeStyle = "rgba(190,225,150,0.45)";
        g.lineWidth = 2;
        for (let k = 0; k < 11; k++) {
          const a = 0.3 + (k / 10) * (Math.PI * 2 - 0.6);
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(Math.cos(a) * p.s * 0.92, Math.sin(a) * p.s * 0.92);
          g.stroke();
        }
        g.strokeStyle = "rgba(20,50,24,0.7)";
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(0, 0, p.s, 0.16, Math.PI * 2 - 0.16);
        g.stroke();
      });
    }
    // Their flowers: pink, two crowns of petals around a gold heart.
    for (const p of pads.filter((_, i) => i % 7 === 0))
      at(p.x + 20, p.y - 14, 34, () => {
        for (const [n, r, w, color] of [
          [9, 24, 9, "#f58fb4"],
          [7, 16, 7, "#ffc6d8"],
        ] as const)
          for (let k = 0; k < n; k++) {
            g.save();
            g.rotate((k / n) * Math.PI * 2 + r);
            g.fillStyle = color;
            g.beginPath();
            g.ellipse(r * 0.62, 0, r * 0.62, w * 0.62, 0, 0, Math.PI * 2);
            g.fill();
            g.restore();
          }
        g.fillStyle = "#f4cf5e";
        g.beginPath();
        g.arc(0, 0, 6, 0, Math.PI * 2);
        g.fill();
      });
  },
  autumn(g, rand, at) {
    const reds = ["#d8341e", "#f06a2c", "#f2a83c", "#b8241c", "#e04a22"];
    for (let i = 0; i < 420; i++) {
      const s = 20 + 15 * rand();
      const turn = rand() * Math.PI * 2;
      const color = reds[Math.floor(rand() * reds.length)] as string;
      at(rand() * SIZE, rand() * SIZE, s * 1.1, () => {
        g.fillStyle = color;
        mapleLeaf(g, 0, 0, s, turn, "rgba(80, 20, 10, 0.5)");
      });
    }
  },
};

/** How each gathers: the size of its picture (units), its reach from the shores, its share of the open water. */
const GATHER: Record<Season, Omit<Floating, "map">> = {
  winter: { tile: 5.2, gather: 0.85, open: 0.12 },
  spring: { tile: 5.5, gather: 0.7, open: 0.3 },
  summer: { tile: 6, gather: 0.75, open: 0.05 },
  autumn: { tile: 5.5, gather: 0.6, open: 0.24 },
};

export function floatingFor(season: Season): Floating {
  const c = document.createElement("canvas");
  c.width = SIZE;
  c.height = SIZE;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  DRAW[season](g, sequence(31), (x, y, r, shape) => {
    for (const ox of [-SIZE, 0, SIZE])
      for (const oy of [-SIZE, 0, SIZE]) {
        if (x + ox + r < 0 || x + ox - r > SIZE || y + oy + r < 0 || y + oy - r > SIZE) continue;
        g.save();
        g.translate(x + ox, y + oy);
        shape();
        g.restore();
      }
  });
  const map = new CanvasTexture(c);
  map.wrapS = RepeatWrapping;
  map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return { map, ...GATHER[season] };
}
