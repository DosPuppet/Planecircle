/**
 * The pictures of the city's screens and shop boards (PLAN-Y, redrawn in PLAN-AA): eight invented brands, never a real
 * one, each drawn on a canvas in two shapes (wide, tall), and sixteen upright boards of plain words (noodles, hotel,
 * taxi…), gathered in one texture. Their katakana are the neon signs' own strokes (`glyphs.ts`): they show whatever fonts
 * the device has.
 */
import { CanvasTexture, Color, SRGBColorSpace } from "three";
import { hash } from "../common/noise";
import { GLYPHS } from "./glyphs";

type G = CanvasRenderingContext2D;

/** The atlas: the wide ads four a row, the tall ones eight a row, the boards sixteen a row (pixels). */
const ATLAS = { w: 2048, h: 1588, wide: [512, 410], tall: [256, 384], board: [128, 384] } as const;
export const ADS = 8;

/** The shops' boards: their word, their light, what it is written in. */
export const BOARDS = [
  ["ラーメン", "#ff3a14", "#fff2c8"],
  ["カラオケ", "#ff1f9e", "#ffffff"],
  ["ホテル", "#6a34ff", "#f2ecff"],
  ["酒", "#ff9a12", "#3a0a04"],
  ["ゲーム", "#0fb8ff", "#ffffff"],
  ["スシ", "#f4f0e4", "#d01818"],
  ["カクテル", "#12d8a0", "#04241c"],
  ["マンガ", "#ffd21a", "#1a1206"],
  ["タクシー", "#ffb400", "#140c02"],
  ["アイス", "#7fe6ff", "#0a3a6a"],
  ["サイバー", "#0a1a3a", "#2ff0ff"],
  ["空", "#1f58ff", "#ffffff"],
  ["ネオン", "#1a0626", "#ff5ad0"],
  ["カメラ", "#e02030", "#ffffff"],
  ["バー", "#0c2a14", "#7dff8a"],
  ["光", "#fff0c0", "#b02a10"],
] as const;

/** Where a shop's board is in the atlas. */
export function boardAt(k: number): [number, number, number, number] {
  const [w, h] = ATLAS.board;
  return [(k * w) / ATLAS.w, 1204 / ATLAS.h, w / ATLAS.w, h / ATLAS.h];
}

/** Where an ad is in the atlas: its corner and its size, as shares of it (from the top left). */
export function adAt(k: number, tall: boolean): [number, number, number, number] {
  const [w, h] = tall ? ATLAS.tall : ATLAS.wide;
  const [x, y] = tall ? [k * w, 820] : [(k % 4) * w, Math.floor(k / 4) * h];
  return [x / ATLAS.w, y / ATLAS.h, w / ATLAS.w, h / ATLAS.h];
}

/** Text with a glow of its own color; `w`: the width it must hold in. */
function glowing(
  g: G,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  w: number,
  font = "sans-serif",
  blur = 0.35,
) {
  g.font = `900 ${size}px ${font}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = color;
  g.shadowBlur = size * blur;
  g.fillStyle = color;
  // (Clear of the edges: the picture grows as it stays.)
  g.fillText(text, x, y, w * 0.9);
  g.shadowBlur = 0;
}

/** Katakana as strokes of light, their middle at (x, y). */
function kana(g: G, text: string, x: number, y: number, size: number, color: string, upright = false) {
  const chars = [...text];
  g.strokeStyle = color;
  g.lineWidth = size * 0.1;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.shadowColor = color;
  g.shadowBlur = size * 0.3;
  chars.forEach((c, i) => {
    const k = i - (chars.length - 1) / 2;
    const [cx, cy] = upright ? [x, y + k * size * 1.08] : [x + k * size * 1.04, y];
    for (const stroke of GLYPHS[c] ?? []) {
      g.beginPath();
      for (const [a, b] of stroke) {
        // Written across, the long vowel's dash lies down.
        const [px, py] = c === "ー" && !upright ? [b, 10 - a] : [a, b];
        g.lineTo(cx + (px / 10 - 0.5) * size, cy + (py / 10 - 0.5) * size);
      }
      g.stroke();
    }
  });
  g.shadowBlur = 0;
}

function sweep(g: G, w: number, h: number, ...stops: string[]) {
  const s = g.createLinearGradient(0, 0, 0, h);
  stops.forEach((c, i) => {
    s.addColorStop(i / Math.max(1, stops.length - 1), c);
  });
  g.fillStyle = s;
  g.fillRect(0, 0, w, h);
}

/** A round glow. */
function halo(g: G, x: number, y: number, r: number, color: string, alpha = 1) {
  const s = g.createRadialGradient(x, y, 0, x, y, r);
  s.addColorStop(0, color);
  s.addColorStop(1, "rgba(0,0,0,0)");
  g.save();
  g.globalAlpha = alpha;
  g.globalCompositeOperation = "lighter";
  g.fillStyle = s;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
  g.restore();
}

function ring(g: G, x: number, y: number, r: number, color: string, width: number, from = 0, to = Math.PI * 2) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.arc(x, y, r, from, to);
  g.stroke();
}

function shape(g: G, points: number[], color: string) {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < points.length; i += 2) g.lineTo(points[i] as number, points[i + 1] as number);
  g.fill();
}

/** A skyline along a floor. */
function towers(g: G, w: number, floor: number, tall: number, color: string, seed: number) {
  g.fillStyle = color;
  for (let x = 0, i = 0; x < w; i++) {
    const bw = w * (0.04 + 0.05 * hash(i, seed));
    const bh = tall * (0.3 + 0.7 * hash(i, seed, 1));
    g.fillRect(x, floor - bh, bw - 1, bh);
    x += bw;
  }
}

/** Each brand's picture, in a box `w` by `h`; `u`: the unit its lines are drawn with. */
const DRAW: ((g: G, w: number, h: number, u: number) => void)[] = [
  // NEXA: an eye that watches.
  (g, w, h, u) => {
    sweep(g, w, h, "#021226", "#04304e", "#01101f");
    const [x, y] = [w / 2, h * 0.38];
    const r = Math.min(w * 0.3, h * 0.27);
    halo(g, x, y, r * 2.2, "#1190d8", 0.8);
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const [r0, r1] = [r * 0.5, r * (0.72 + 0.22 * hash(i, 5))];
      g.strokeStyle = i % 5 ? "#29d3ff" : "#ff3fc8";
      g.lineWidth = u * 2;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
      g.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
      g.stroke();
    }
    ring(g, x, y, r, "#8ff0ff", u * 4);
    ring(g, x, y, r * 1.18, "#22b9ff", u * 2, 0.4, 2.6);
    ring(g, x, y, r * 1.18, "#ff3fc8", u * 3, 3.5, 5.7);
    g.fillStyle = "#010409";
    g.beginPath();
    g.arc(x, y, r * 0.44, 0, 7);
    g.fill();
    halo(g, x - r * 0.16, y - r * 0.18, r * 0.24, "#ffffff");
    // The lids.
    for (const s of [-1, 1]) {
      g.strokeStyle = "#d8fbff";
      g.lineWidth = u * 5;
      g.beginPath();
      g.moveTo(x - r * 1.75, y);
      g.quadraticCurveTo(x, y + s * r * 2.05, x + r * 1.75, y);
      g.stroke();
    }
    glowing(g, "NEXA", x, h * 0.78, h * (w > h ? 0.19 : 0.13), "#eafcff", w * 0.86);
    glowing(g, "THINK FASTER", x, h * 0.92, h * (w > h ? 0.065 : 0.045), "#ff5fd0", w * 0.8, "monospace");
  },
  // SYNTH RAMEN: a steaming bowl.
  (g, w, h, u) => {
    sweep(g, w, h, "#3a0606", "#8a1c08", "#2a0503");
    const x = w / 2;
    const y = h * (w > h ? 0.56 : 0.5);
    const r = Math.min(w * 0.36, h * 0.36);
    halo(g, x, y - r * 0.3, r * 2, "#ff8a1e", 0.9);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      shape(
        g,
        [x, y, x + Math.cos(a) * w, y + Math.sin(a) * w, x + Math.cos(a + 0.2) * w, y + Math.sin(a + 0.2) * w],
        "rgba(255,190,60,0.1)",
      );
    }
    // Steam.
    g.lineCap = "round";
    for (let i = 0; i < 5; i++) {
      const sx = x + (i - 2) * r * 0.34;
      g.strokeStyle = "rgba(255,240,220,0.5)";
      g.lineWidth = u * 6;
      g.beginPath();
      g.moveTo(sx, y - r * 0.5);
      g.bezierCurveTo(sx - r * 0.25, y - r * 0.8, sx + r * 0.25, y - r, sx, y - r * 1.32);
      g.stroke();
    }
    // The broth, the noodles, half an egg, a slice of naruto, the chopsticks.
    g.fillStyle = "#ffb43a";
    g.beginPath();
    g.ellipse(x, y - r * 0.12, r, r * 0.34, 0, 0, 7);
    g.fill();
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = i % 2 ? "#ffe9a8" : "#f7cf6a";
      g.lineWidth = u * 4;
      g.beginPath();
      const s = (i / 15 - 0.5) * 1.5 * r;
      g.moveTo(x + s, y - r * 0.05);
      g.quadraticCurveTo(x + s * 0.4 + r * 0.2, y - r * 0.42, x + s * 0.7 + r * 0.25, y - r * 0.12);
      g.stroke();
    }
    g.fillStyle = "#fffdf5";
    g.beginPath();
    g.ellipse(x - r * 0.45, y - r * 0.2, r * 0.24, r * 0.17, -0.3, 0, 7);
    g.fill();
    g.fillStyle = "#ff8a12";
    g.beginPath();
    g.ellipse(x - r * 0.45, y - r * 0.2, r * 0.12, r * 0.09, -0.3, 0, 7);
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.ellipse(x + r * 0.42, y - r * 0.17, r * 0.2, r * 0.14, 0.2, 0, 7);
    g.fill();
    ring(g, x + r * 0.42, y - r * 0.17, r * 0.07, "#ff4f9a", u * 4, 0, 5);
    for (const d of [0, 0.12]) {
      g.strokeStyle = "#2a0a04";
      g.lineWidth = u * 7;
      g.beginPath();
      g.moveTo(x + r * (0.1 + d), y - r * 0.15);
      g.lineTo(x + r * (0.95 + d), y - r * 1.15);
      g.stroke();
    }
    g.fillStyle = "#d8201a";
    g.beginPath();
    g.moveTo(x - r, y - r * 0.1);
    g.bezierCurveTo(x - r * 0.9, y + r * 0.7, x - r * 0.4, y + r * 0.8, x, y + r * 0.8);
    g.bezierCurveTo(x + r * 0.4, y + r * 0.8, x + r * 0.9, y + r * 0.7, x + r, y - r * 0.1);
    g.bezierCurveTo(x + r * 0.6, y + r * 0.3, x - r * 0.6, y + r * 0.3, x - r, y - r * 0.1);
    g.fill();
    kana(g, "ラーメン", x, h * (w > h ? 0.11 : 0.09), w * (w > h ? 0.1 : 0.17), "#ffe07a");
    glowing(g, "SYNTH RAMEN", x, h * 0.86, h * (w > h ? 0.13 : 0.09), "#fff3d0", w * 0.92);
    glowing(g, "24H", w * 0.87, h * 0.25, h * 0.07, "#ffffff", w * 0.2, "monospace");
  },
  // OMNI//CORP: a crystal over the city it owns.
  (g, w, h, u) => {
    sweep(g, w, h, "#0c0626", "#2a1068", "#0a0418");
    const x = w / 2;
    const y = h * 0.36;
    const r = Math.min(w, h) * 0.26;
    halo(g, x, y, r * 2.6, "#7a3cff", 0.9);
    for (let i = 4; i > 0; i--) {
      const s = (r * i) / 4;
      const p = Array.from({ length: 6 }, (_, k) => {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        return [x + Math.cos(a) * s, y + Math.sin(a) * s];
      }).flat();
      shape(g, p, ["#f3eaff", "#b58cff", "#6b34e8", "#2f1590"][i - 1] as string);
    }
    shape(g, [x, y - r, x + r * 0.87, y - r / 2, x, y], "rgba(120,240,255,0.55)");
    shape(g, [x, y - r, x - r * 0.87, y - r / 2, x, y], "rgba(255,255,255,0.16)");
    towers(g, w, h * 0.72, h * 0.26, "#1a0b4a", 3);
    towers(g, w, h * 0.72, h * 0.16, "#0b0426", 9);
    g.fillStyle = "#22e4ff";
    for (let i = 0; i < 90; i++) g.fillRect(hash(i, 1, 9) * w, h * (0.6 + 0.11 * hash(i, 2, 9)), u * 2, u * 2);
    g.fillStyle = "#0b0426";
    g.fillRect(0, h * 0.72, w, h * 0.28);
    glowing(g, "OMNI//CORP", x, h * 0.81, h * (w > h ? 0.13 : 0.08), "#ece2ff", w * 0.9);
    glowing(g, "WE OWN TOMORROW", x, h * 0.93, h * (w > h ? 0.06 : 0.04), "#4fe9ff", w * 0.86, "monospace");
  },
  // DREAM.EXE: a sleeper under a visor, before a setting sun.
  (g, w, h, u) => {
    sweep(g, w, h, "#2b0a52", "#c2187f", "#ff7a4a");
    const x = w * 0.5;
    const y = h * 0.44;
    const r = Math.min(w, h) * 0.34;
    const sun = g.createLinearGradient(0, y - r, 0, y + r);
    sun.addColorStop(0, "#fff27a");
    sun.addColorStop(1, "#ff2d8c");
    g.fillStyle = sun;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
    g.fillStyle = "#c2187f";
    for (let i = 0; i < 6; i++) g.fillRect(x - r, y + r * (0.05 + i * 0.16), 2 * r, u * (2 + i * 1.6));
    // The profile, looking left.
    const s = r * 1.15;
    const [px, py] = [x + s * 0.12, y + s * 0.18];
    const at = (a: number, b: number): [number, number] => [px + a * s, py + b * s];
    g.fillStyle = "#14062c";
    g.beginPath();
    g.moveTo(...at(0.75, 0.95));
    g.bezierCurveTo(...at(0.9, 0.2), ...at(0.7, -0.75), ...at(0.1, -0.78));
    g.bezierCurveTo(...at(-0.3, -0.78), ...at(-0.45, -0.5), ...at(-0.44, -0.28));
    g.lineTo(...at(-0.6, 0.06));
    g.lineTo(...at(-0.47, 0.1));
    g.lineTo(...at(-0.52, 0.22));
    g.lineTo(...at(-0.45, 0.27));
    g.lineTo(...at(-0.48, 0.37));
    g.bezierCurveTo(...at(-0.42, 0.52), ...at(-0.25, 0.5), ...at(-0.12, 0.48));
    g.lineTo(...at(-0.1, 0.95));
    g.fill();
    g.fillStyle = "#5dff9a";
    g.shadowColor = "#5dff9a";
    g.shadowBlur = u * 18;
    g.beginPath();
    g.moveTo(...at(-0.52, -0.24));
    g.lineTo(...at(0.12, -0.3));
    g.lineTo(...at(0.12, -0.06));
    g.lineTo(...at(-0.56, -0.02));
    g.fill();
    g.shadowBlur = 0;
    g.fillStyle = "#14062c";
    g.fillRect(0, h * 0.74, w, h * 0.26);
    glowing(g, "DREAM.EXE", w / 2, h * 0.83, h * (w > h ? 0.13 : 0.085), "#ff8fd8", w * 0.9);
    glowing(g, "SLEEP IS OPTIONAL", w / 2, h * 0.94, h * (w > h ? 0.06 : 0.04), "#8dffb8", w * 0.88, "monospace");
  },
  // KAIJU COLA: the monster over the city, the can.
  (g, w, h) => {
    sweep(g, w, h, "#ff9a1e", "#e8261c", "#5c0410");
    const x = w * (w > h ? 0.36 : 0.5);
    const floor = h * 0.72;
    const s = Math.min(w * 0.55, h * 0.62);
    halo(g, x, floor - s * 0.5, s, "#ffd84a", 0.9);
    const at = (p: number[]) => p.map((v, i) => (i % 2 ? floor - v * s : x + v * s));
    // Its tail and body, its back's plates, its head, its arm.
    shape(
      g,
      at([
        -0.75, 0.02, -0.35, 0.12, -0.2, 0.3, -0.18, 0.56, -0.04, 0.78, 0.12, 0.84, 0.32, 0.8, 0.36, 0.73, 0.2, 0.71, 0.33, 0.67,
        0.14, 0.62, 0.16, 0.5, 0.34, 0.46, 0.33, 0.41, 0.17, 0.42, 0.22, 0.26, 0.3, 0, 0.08, 0, 0.02, 0.14, -0.06, 0, -0.26, 0,
        -0.3, 0.05,
      ]),
      "#1c0508",
    );
    shape(g, at([-0.36, 0.13, -0.42, 0.28, -0.27, 0.22]), "#1c0508");
    shape(g, at([-0.26, 0.24, -0.38, 0.44, -0.19, 0.4]), "#1c0508");
    shape(g, at([-0.2, 0.42, -0.34, 0.66, -0.11, 0.62]), "#1c0508");
    shape(g, at([-0.12, 0.62, -0.18, 0.84, 0, 0.78]), "#1c0508");
    g.fillStyle = "#fff6a0";
    g.fillRect(x + 0.14 * s, floor - 0.79 * s, s * 0.05, s * 0.022);
    towers(g, w, floor + 2, h * 0.17, "#3a0610", 21);
    g.fillStyle = "#3a0610";
    g.fillRect(0, floor, w, h - floor);
    if (w > h) {
      const [cx, cy, cw, ch] = [w * 0.78, h * 0.4, w * 0.17, h * 0.5];
      const can = g.createLinearGradient(cx - cw / 2, 0, cx + cw / 2, 0);
      for (const [o, c] of [
        [0, "#7a0a14"],
        [0.25, "#ff5a4a"],
        [0.4, "#ffd0c0"],
        [0.55, "#e01a22"],
        [1, "#5a0610"],
      ] as const)
        can.addColorStop(o, c);
      g.fillStyle = can;
      g.fillRect(cx - cw / 2, cy - ch / 2, cw, ch);
      g.fillStyle = "#e8e8ee";
      g.beginPath();
      g.ellipse(cx, cy - ch / 2, cw / 2, cw * 0.14, 0, 0, 7);
      g.fill();
      g.fillStyle = "#ffffff";
      g.save();
      g.translate(cx, cy);
      g.rotate(-Math.PI / 2);
      glowing(g, "KAIJU", 0, 0, cw * 0.5, "#fff2c0", ch * 0.8);
      g.restore();
    }
    glowing(g, "KAIJU COLA", w / 2, h * 0.83, h * (w > h ? 0.14 : 0.085), "#ffe9b0", w * 0.92);
    glowing(g, "TASTE THE QUAKE", w / 2, h * 0.94, h * (w > h ? 0.06 : 0.04), "#ff9a7a", w * 0.86, "monospace");
  },
  // HYPERLINK: a tunnel of light.
  (g, w, h, u) => {
    sweep(g, w, h, "#00140c", "#003a22", "#000f09");
    const [x, y] = [w / 2, h * 0.4];
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2 + 0.05 * hash(i, 4);
      const far = Math.hypot(w, h);
      const s = g.createLinearGradient(x, y, x + Math.cos(a) * far * 0.6, y + Math.sin(a) * far * 0.6);
      s.addColorStop(0, "rgba(0,0,0,0)");
      s.addColorStop(1, i % 3 ? "#4dffa0" : "#22e4ff");
      g.strokeStyle = s;
      g.lineWidth = u * (1.5 + 4 * hash(i, 6));
      g.beginPath();
      g.moveTo(x + Math.cos(a) * h * 0.05, y + Math.sin(a) * h * 0.05);
      g.lineTo(x + Math.cos(a) * far, y + Math.sin(a) * far);
      g.stroke();
    }
    for (let i = 1; i < 6; i++) ring(g, x, y, h * 0.05 * i ** 1.45, `rgba(140,255,200,${0.75 - i * 0.1})`, u * 2);
    halo(g, x, y, h * 0.26, "#d8fff0");
    g.fillStyle = "rgba(0,18,10,0.82)";
    g.fillRect(0, h * 0.7, w, h * 0.3);
    glowing(g, "HYPERLINK", x, h * 0.8, h * (w > h ? 0.14 : 0.085), "#e2fff0", w * 0.9);
    glowing(g, "NEURAL 5G", x, h * 0.93, h * (w > h ? 0.065 : 0.045), "#4dffa0", w * 0.8, "monospace");
  },
  // ZERO GRAVITY: a taxi leaving a ringed world.
  (g, w, h, u) => {
    sweep(g, w, h, "#030420", "#101a6a", "#2a1a80");
    for (let i = 0; i < 120; i++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + 0.7 * hash(i, 1, 4)})`;
      g.fillRect(hash(i, 2, 4) * w, hash(i, 3, 4) * h * 0.75, u * 1.8, u * 1.8);
    }
    const [x, y] = [w * 0.36, h * 0.36];
    const r = Math.min(w, h) * 0.24;
    halo(g, x, y, r * 2.1, "#5a7bff", 0.8);
    const back = (a: number, b: number) => {
      for (const [k, c] of [
        [1.9, "#c9b6ff"],
        [1.66, "#7df0ff"],
        [1.46, "#8a6cff"],
      ] as const) {
        g.strokeStyle = c;
        g.lineWidth = u * 7;
        g.beginPath();
        g.ellipse(x, y, r * k, r * k * 0.26, -0.35, a, b);
        g.stroke();
      }
    };
    back(Math.PI, Math.PI * 2);
    const s = g.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    s.addColorStop(0, "#d6f6ff");
    s.addColorStop(0.5, "#4a8cff");
    s.addColorStop(1, "#141a70");
    g.fillStyle = s;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
    back(0, Math.PI);
    // The taxi and its trail.
    const [tx, ty, t] = [w * 0.74, h * 0.45, Math.min(w, h) * 0.17];
    const trail = g.createLinearGradient(tx - t * 3, ty + t, tx, ty);
    trail.addColorStop(0, "rgba(255,80,200,0)");
    trail.addColorStop(1, "#ff66d8");
    shape(g, [tx - t * 3, ty + t * 1.05, tx - t * 0.8, ty - t * 0.05, tx - t * 0.8, ty + t * 0.2], "#ff66d8");
    g.fillStyle = trail;
    shape(
      g,
      [
        tx - t,
        ty + t * 0.1,
        tx - t * 0.7,
        ty - t * 0.2,
        tx - t * 0.2,
        ty - t * 0.48,
        tx + t * 0.4,
        ty - t * 0.44,
        tx + t * 0.75,
        ty - t * 0.12,
        tx + t * 1.05,
        ty,
        tx + t,
        ty + t * 0.2,
        tx - t * 0.9,
        ty + t * 0.26,
      ],
      "#ffd23a",
    );
    shape(
      g,
      [tx - t * 0.5, ty - t * 0.16, tx - t * 0.14, ty - t * 0.4, tx + t * 0.34, ty - t * 0.37, tx + t * 0.6, ty - t * 0.12],
      "#0c1240",
    );
    g.fillStyle = "rgba(4,4,30,0.75)";
    g.fillRect(0, h * 0.7, w, h * 0.3);
    glowing(g, "ZERO GRAVITY", w / 2, h * 0.8, h * (w > h ? 0.13 : 0.075), "#e6f4ff", w * 0.92);
    glowing(g, "SKY TAXI", w / 2, h * 0.93, h * (w > h ? 0.065 : 0.045), "#ffd23a", w * 0.8, "monospace");
  },
  // MANA DRINK: a can, five lights around it.
  (g, w, h, u) => {
    sweep(g, w, h, "#04281e", "#0b7a4c", "#02160f");
    const [x, y] = [w / 2, h * 0.38];
    const r = Math.min(w, h) * 0.32;
    halo(g, x, y, r * 2.2, "#b8ff5a", 0.75);
    const cw = r * 0.72;
    const ch = r * 1.7;
    const can = g.createLinearGradient(x - cw / 2, 0, x + cw / 2, 0);
    for (const [o, c] of [
      [0, "#0a3a2a"],
      [0.25, "#5affa8"],
      [0.4, "#eafff4"],
      [0.6, "#18b878"],
      [1, "#062a1e"],
    ] as const)
      can.addColorStop(o, c);
    g.fillStyle = can;
    g.fillRect(x - cw / 2, y - ch / 2, cw, ch);
    g.fillStyle = "#e6f2ee";
    g.beginPath();
    g.ellipse(x, y - ch / 2, cw / 2, cw * 0.15, 0, 0, 7);
    g.fill();
    shape(g, [x, y - ch * 0.32, x + cw * 0.34, y, x, y + ch * 0.32, x - cw * 0.34, y], "#04281e");
    shape(g, [x, y - ch * 0.24, x + cw * 0.25, y, x, y + ch * 0.24, x - cw * 0.25, y], "#ffd23a");
    ["#fff6c8", "#4aa8ff", "#7a4a9a", "#ff4a32", "#5dff6a"].forEach((c, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5 + 0.3;
      const [ox, oy] = [x + Math.cos(a) * r * 1.18, y + Math.sin(a) * r * 0.92];
      halo(g, ox, oy, r * 0.42, c);
      g.fillStyle = c;
      g.beginPath();
      g.arc(ox, oy, r * 0.14, 0, 7);
      g.fill();
    });
    ring(g, x, y, r * 1.06, "rgba(220,255,200,0.35)", u * 2);
    g.fillStyle = "rgba(2,22,15,0.8)";
    g.fillRect(0, h * 0.72, w, h * 0.28);
    glowing(g, "MANA DRINK", x, h * 0.82, h * (w > h ? 0.13 : 0.085), "#eaffd8", w * 0.9);
    glowing(g, "+1/+1 ALL DAY", x, h * 0.94, h * (w > h ? 0.06 : 0.04), "#ffd23a", w * 0.86, "monospace");
  },
];

/** A shop's board: backlit plastic, a frame, its word upright, a line of small print. */
function board(g: G, k: number, w: number, h: number) {
  const [word, ground, ink] = BOARDS[k] as (typeof BOARDS)[number];
  g.fillStyle = ground;
  g.fillRect(0, 0, w, h);
  // Brighter along the tubes behind it.
  const s = g.createLinearGradient(0, 0, w, 0);
  s.addColorStop(0, "rgba(0,0,0,0.35)");
  s.addColorStop(0.5, "rgba(255,255,255,0.28)");
  s.addColorStop(1, "rgba(0,0,0,0.35)");
  g.fillStyle = s;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = ink;
  g.lineWidth = w * 0.03;
  g.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14);
  const n = [...word].length;
  const size = Math.min(w * 0.7, (h - w * 0.75) / (n * 1.08));
  kana(g, word, w / 2, h / 2 - w * 0.12, size, ink, true);
  g.fillStyle = ink;
  g.font = `bold ${w * 0.15}px monospace`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(["24H", "B2F", "OPEN", "8F"][k % 4] as string, w / 2, h - w * 0.24);
}

export interface AdAtlas {
  texture: CanvasTexture;
  /** What each ad sheds around it: its mean color. */
  colors: Color[];
}

export function adAtlas(anisotropy: number): AdAtlas {
  const c = document.createElement("canvas");
  c.width = ATLAS.w;
  c.height = ATLAS.h;
  const g = c.getContext("2d") as G;
  const mean = document.createElement("canvas");
  mean.width = 1;
  mean.height = 1;
  const one = mean.getContext("2d", { willReadFrequently: true }) as G;
  one.imageSmoothingQuality = "high";
  const colors = DRAW.map((draw, k) => {
    for (const tall of [false, true]) {
      const [x, y, w, h] = adAt(k, tall);
      g.save();
      g.translate(x * ATLAS.w, y * ATLAS.h);
      g.beginPath();
      g.rect(0, 0, w * ATLAS.w, h * ATLAS.h);
      g.clip();
      draw(g, w * ATLAS.w, h * ATLAS.h, (h * ATLAS.h) / 410);
      g.restore();
    }
    // Its mean: the picture brought down to a pixel, step by step.
    const [x, y, w, h] = adAt(k, false);
    const small = document.createElement("canvas");
    small.width = 32;
    small.height = 32;
    (small.getContext("2d") as G).drawImage(c, x * ATLAS.w, y * ATLAS.h, w * ATLAS.w, h * ATLAS.h, 0, 0, 32, 32);
    one.drawImage(small, 0, 0, 1, 1);
    const [r, v, b] = one.getImageData(0, 0, 1, 1).data as unknown as [number, number, number];
    const color = new Color().setRGB(r / 255, v / 255, b / 255, SRGBColorSpace);
    // As strong for each: only its hue counts, deepened.
    const hsl = { h: 0, s: 0, l: 0 };
    color.getHSL(hsl);
    return color.setHSL(hsl.h, Math.min(1, hsl.s * 1.5 + 0.15), 0.5);
  });
  BOARDS.forEach((_, k) => {
    const [x, y, w, h] = boardAt(k);
    g.save();
    g.translate(x * ATLAS.w, y * ATLAS.h);
    board(g, k, w * ATLAS.w, h * ATLAS.h);
    g.restore();
  });
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.flipY = false;
  return { texture, colors };
}
