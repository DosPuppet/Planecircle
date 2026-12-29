/**
 * The pictures of the 3D board's effects (PLAN-AC), drawn once on canvases: the shapes of the sprites (a glow, a spark, a
 * puff of smoke, a leaf…), the circles of runes and their sigils (glyphs drawn as strokes: no runic font needed), and a
 * noise for flames, cracks and the edge of a burning card. One channel each.
 */
import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping, RGBAFormat } from "three";
import { fractal, hash, sequence } from "../common/noise";

/** The sprites' shapes, by their cell in the sheet (four across, two down). */
export const SHAPES = { glow: 0, spark: 1, smoke: 2, leaf: 3, shard: 4, star: 5, feather: 6, drop: 7 } as const;
export type Shape = keyof typeof SHAPES;

const CELL = 128;

function sheet(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = "#000";
  g.fillRect(0, 0, width, height);
  return [c, g];
}

function red(c: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(c);
  t.format = RedFormat;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.flipY = false;
  return t;
}

/** A round light fading to nothing at `r`, brighter towards its heart as `power` grows. */
function blob(g: CanvasRenderingContext2D, x: number, y: number, r: number, light: number, power = 2) {
  const fill = g.createRadialGradient(x, y, 0, x, y, r);
  for (let i = 0; i <= 10; i++) fill.addColorStop(i / 10, `rgba(255,255,255,${light * (1 - i / 10) ** power})`);
  g.fillStyle = fill;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** The sheet of the sprites' shapes. */
export function spriteSheet(): CanvasTexture {
  const [c, g] = sheet(CELL * 4, CELL * 2);
  const rand = sequence(5);
  const draw = (shape: Shape, paint: () => void) => {
    const i = SHAPES[shape];
    g.save();
    g.beginPath();
    g.rect((i % 4) * CELL, Math.floor(i / 4) * CELL, CELL, CELL);
    g.clip();
    g.translate(((i % 4) + 0.5) * CELL, (Math.floor(i / 4) + 0.5) * CELL);
    paint();
    g.restore();
  };
  const R = CELL * 0.48;
  draw("glow", () => {
    blob(g, 0, 0, R, 0.6, 1.8);
    blob(g, 0, 0, R * 0.4, 1, 1.4);
  });
  // A streak: its head at the bottom of the cell's upright axis, drawn along its flight.
  draw("spark", () => {
    g.save();
    g.scale(0.22, 1);
    blob(g, 0, 0, R, 0.9, 1.3);
    g.scale(0.5, 0.92);
    blob(g, 0, 0, R, 1, 0.7);
    g.restore();
  });
  draw("smoke", () => {
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * R * 0.52;
      blob(g, Math.cos(a) * d, Math.sin(a) * d, R * (0.24 + rand() * 0.22), 0.3, 1.2);
    }
  });
  draw("leaf", () => {
    g.rotate(0.5);
    g.fillStyle = "#c8c8c8";
    g.beginPath();
    g.moveTo(0, -R * 0.92);
    g.bezierCurveTo(R * 0.62, -R * 0.35, R * 0.5, R * 0.45, 0, R * 0.78);
    g.bezierCurveTo(-R * 0.5, R * 0.45, -R * 0.62, -R * 0.35, 0, -R * 0.92);
    g.fill();
    g.strokeStyle = "#fff";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, -R * 0.8);
    g.lineTo(0, R * 0.95);
    for (const s of [-1, 1])
      for (const y of [-0.35, 0, 0.35]) {
        g.moveTo(0, R * (y + 0.12));
        g.lineTo(s * R * 0.32, R * (y - 0.12));
      }
    g.stroke();
  });
  draw("shard", () => {
    const facets: [string, number[]][] = [
      ["#ffffff", [0, -0.95, 0.3, -0.1, 0.04, 0.9]],
      ["#8c8c8c", [0, -0.95, -0.3, 0.05, 0.04, 0.9]],
      ["#d0d0d0", [0, -0.95, 0.06, -0.1, 0.04, 0.9]],
    ];
    for (const [tone, p] of facets) {
      g.fillStyle = tone;
      g.beginPath();
      g.moveTo((p[0] as number) * R, (p[1] as number) * R);
      g.lineTo((p[2] as number) * R, (p[3] as number) * R);
      g.lineTo((p[4] as number) * R, (p[5] as number) * R);
      g.fill();
    }
  });
  draw("star", () => {
    for (const turn of [0, Math.PI / 2]) {
      g.save();
      g.rotate(turn);
      g.scale(0.09, 1);
      blob(g, 0, 0, R, 1, 1.3);
      g.restore();
    }
    blob(g, 0, 0, R * 0.45, 0.9, 2.2);
  });
  draw("feather", () => {
    g.rotate(-0.4);
    const fill = g.createLinearGradient(-R * 0.35, 0, R * 0.35, 0);
    fill.addColorStop(0, "#6a6a6a");
    fill.addColorStop(0.55, "#ffffff");
    fill.addColorStop(1, "#9a9a9a");
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(0, -R * 0.95);
    g.bezierCurveTo(R * 0.45, -R * 0.5, R * 0.34, R * 0.3, R * 0.03, R * 0.6);
    g.lineTo(0, R * 0.95);
    g.lineTo(-R * 0.05, R * 0.6);
    g.bezierCurveTo(-R * 0.3, R * 0.3, -R * 0.3, -R * 0.5, 0, -R * 0.95);
    g.fill();
  });
  draw("drop", () => {
    blob(g, 0, 0, R * 0.8, 0.35, 0.8);
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = 7;
    g.beginPath();
    g.arc(0, 0, R * 0.66, 0, Math.PI * 2);
    g.stroke();
    blob(g, -R * 0.25, -R * 0.28, R * 0.32, 1, 1.2);
  });
  return red(c);
}

const RUNE = 512;

/** A glyph: two to four strokes in a small box, like a rune (a stave, its branches, its crossings). */
function glyph(g: CanvasRenderingContext2D, h: number, rand: () => number) {
  const w = h * 0.55;
  g.beginPath();
  g.moveTo(0, -h / 2);
  g.lineTo(0, h / 2);
  const strokes = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < strokes; i++) {
    const from = -h / 2 + rand() * h * 0.6;
    const side = rand() < 0.5 ? -1 : 1;
    g.moveTo(0, from);
    g.lineTo(side * w * (0.5 + rand() * 0.5), from + h * (0.15 + rand() * 0.35) * (rand() < 0.5 ? -1 : 1));
  }
  g.stroke();
}

const circle = (g: CanvasRenderingContext2D, r: number, x = 0, y = 0, a0 = 0, a1 = Math.PI * 2) => {
  g.beginPath();
  g.arc(x, y, r, a0, a1);
  g.stroke();
};

/** An outer ring: circles, a band of runes between them, marks around, small moons on its edge. */
function ring(g: CanvasRenderingContext2D, seed: number) {
  const rand = sequence(seed);
  g.lineWidth = 5;
  circle(g, RUNE * 0.44);
  g.lineWidth = 2.5;
  circle(g, RUNE * 0.455);
  circle(g, RUNE * 0.345);
  g.lineWidth = 4;
  circle(g, RUNE * 0.33);
  const runes = 20 + (seed % 3) * 4;
  g.lineWidth = 3.6;
  for (let i = 0; i < runes; i++) {
    g.save();
    g.rotate((i / runes) * Math.PI * 2);
    g.translate(0, -RUNE * 0.393);
    glyph(g, RUNE * 0.066, rand);
    g.restore();
  }
  for (let i = 0; i < 72; i++) {
    g.save();
    g.rotate((i / 72) * Math.PI * 2);
    g.lineWidth = i % 6 ? 1.6 : 3.4;
    g.beginPath();
    g.moveTo(0, -RUNE * 0.455);
    g.lineTo(0, -RUNE * (i % 6 ? 0.468 : 0.485));
    g.stroke();
    g.restore();
  }
  const moons = 3 + (seed % 2);
  for (let i = 0; i < moons; i++) {
    const a = (i / moons) * Math.PI * 2 + 0.3;
    const x = Math.cos(a) * RUNE * 0.338;
    const y = Math.sin(a) * RUNE * 0.338;
    g.fillStyle = "#000";
    g.beginPath();
    g.arc(x, y, RUNE * 0.032, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 3;
    circle(g, RUNE * 0.032, x, y);
    blob(g, x, y, RUNE * 0.022, 1, 1);
  }
}

/** An inner sigil: a star polygon in its circles, arcs between its points, an eye at its heart. */
function sigil(g: CanvasRenderingContext2D, points: number, skip: number) {
  const r = RUNE * 0.42;
  g.lineWidth = 5;
  circle(g, r);
  g.lineWidth = 2.5;
  circle(g, r * 0.93);
  g.lineWidth = 4.5;
  for (let start = 0; start < (points % skip === 0 ? skip : 1); start++) {
    g.beginPath();
    for (let i = 0; i <= points; i++) {
      const a = ((start + i * skip) / points) * Math.PI * 2 - Math.PI / 2;
      if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.stroke();
  }
  g.lineWidth = 2.5;
  for (let i = 0; i < points; i++) {
    const a = ((i + 0.5) / points) * Math.PI * 2 - Math.PI / 2;
    circle(g, r * 0.13, Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74);
    const b = (i / points) * Math.PI * 2 - Math.PI / 2;
    blob(g, Math.cos(b) * r, Math.sin(b) * r, 15, 1, 0.8);
  }
  g.lineWidth = 4;
  circle(g, r * 0.3);
  g.lineWidth = 2;
  circle(g, r * 0.24);
  blob(g, 0, 0, r * 0.2, 0.9, 1.4);
}

/** The sheet of the circles of runes. */
export function runeSheet(): CanvasTexture {
  const [c, g] = sheet(RUNE * 4, RUNE * 2);
  g.strokeStyle = "#fff";
  g.lineCap = "round";
  g.lineJoin = "round";
  const stars = [
    [5, 2],
    [7, 3],
    [6, 2],
    [8, 3],
  ] as const;
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate((i + 0.5) * RUNE, RUNE * 0.5);
    ring(g, 7 + i * 5);
    g.restore();
    g.save();
    g.translate((i + 0.5) * RUNE, RUNE * 1.5);
    const [points, skip] = stars[i] as (typeof stars)[number];
    sigil(g, points, skip);
    g.restore();
  }
  return red(c);
}

const NOISE = 128;

/** A tile of noise: slow billows (R), others across them (G), a finer grain (B), one random value per texel (A). */
export function fxNoise(): DataTexture {
  const layers = [fractal(NOISE, 1, 4, 4, 211), fractal(NOISE, 1, 6, 4, 247), fractal(NOISE, 1, 16, 2, 283)] as const;
  const pixels = new Uint8Array(NOISE * NOISE * 4);
  for (let i = 0; i < NOISE * NOISE; i++) {
    for (const [n, layer] of layers.entries()) pixels[i * 4 + n] = Math.round((layer[i] as number) * 255);
    pixels[i * 4 + 3] = Math.floor(hash(i % NOISE, Math.floor(i / NOISE), 9, 57) * 256);
  }
  const t = new DataTexture(pixels, NOISE, NOISE, RGBAFormat);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
