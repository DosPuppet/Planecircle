/**
 * What is tooled into the leather of the battlefields (PLAN-AB), drawn once per size of mat: a plait of three strands
 * between two fillets, a knot in each corner, scrolls growing out of it, all gilded; a line of saddle stitches at the
 * edge; in the middle, pressed without gold, a great tree in a ring. One texture: gold (R), what is pressed or sewn (G).
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGFormat, UnsignedByteType } from "three";

/** Where things lie from the edge of a mat (plan units). */
const STITCH = 0.1;
const OUTER = 0.21;
const PLAIT = 0.4;
const INNER = 0.59;
/** The corner's knot: its half side. */
const KNOT = 0.25;

type Pen = CanvasRenderingContext2D;

/** Strokes a curve given by its points. */
function curve(g: Pen, points: [number, number][]): void {
  g.beginPath();
  points.forEach(([x, y], i) => {
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  });
  g.stroke();
}

/**
 * A plait of three strands along a run of `long`, about its middle line: each strand swings from side to side; coming
 * back in, it passes over the one going out.
 */
function plait(g: Pen, long: number, at: (u: number, v: number) => [number, number], swing: number, width: number): void {
  const turns = Math.max(1, Math.round(long / 0.62));
  const k = (turns * 2 * Math.PI) / long;
  const strand = (i: number, u: number) => swing * Math.sin(k * u + (i * 2 * Math.PI) / 3);
  const quarter = Math.PI / 2 / k;
  const run = (over: boolean, draw: (points: [number, number][]) => void) => {
    for (let i = 0; i < 3; i++) {
      // Each quarter of a swing either leaves the middle or comes back to it.
      const from = -(((i * 2 * Math.PI) / 3) % (Math.PI / 2)) / k;
      for (let u = from; u < long; u += quarter) {
        const mid = k * (u + quarter / 2) + (i * 2 * Math.PI) / 3;
        if (Math.sin(mid) * Math.cos(mid) < 0 !== over) continue;
        const points: [number, number][] = [];
        for (let n = 0; n <= 6; n++) {
          const x = Math.min(long, Math.max(0, u + (n / 6) * quarter));
          points.push(at(x, strand(i, x)));
        }
        draw(points);
      }
    }
  };
  g.lineCap = "round";
  g.lineWidth = width;
  run(false, (p) => curve(g, p));
  g.lineCap = "butt";
  run(true, (p) => {
    g.globalCompositeOperation = "destination-out";
    g.lineWidth = width * 2.1;
    curve(g, p.slice(1, -1));
    g.globalCompositeOperation = "source-over";
    g.lineWidth = width;
    curve(g, p);
  });
}

/** A scroll: a line that winds in on itself, a bud at its heart, a leaf on its back. */
function scroll(g: Pen, x: number, y: number, angle: number, size: number, hand: number): void {
  const points: [number, number][] = [];
  let [px, py, a] = [x, y, angle];
  const steps = 46;
  for (let i = 0; i <= steps; i++) {
    points.push([px, py]);
    const s = i / steps;
    const stride = (size * 2.6) / steps;
    px += Math.cos(a) * stride;
    py += Math.sin(a) * stride;
    a += hand * (0.02 + 0.26 * s * s);
  }
  curve(g, points);
  const [hx, hy] = points[steps] as [number, number];
  g.beginPath();
  g.arc(hx, hy, size * 0.075, 0, 7);
  g.fill();
  for (const [n, k] of [
    [15, 1],
    [27, 0.7],
  ] as const) {
    const [lx, ly] = points[n] as [number, number];
    const [bx, by] = points[n - 1] as [number, number];
    const way = Math.atan2(ly - by, lx - bx) - hand * 0.75;
    leaf(g, lx, ly, way, size * 0.3 * k);
  }
}

function leaf(g: Pen, x: number, y: number, way: number, long: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(way);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(long * 0.45, -long * 0.3, long, 0);
  g.quadraticCurveTo(long * 0.45, long * 0.3, 0, 0);
  g.fill();
  g.restore();
}

/** The corner's knot: two loops through each other in a square. */
function knot(g: Pen, x: number, y: number): void {
  const r = KNOT;
  g.lineWidth = 0.022;
  g.strokeRect(x - r, y - r, 2 * r, 2 * r);
  const loop = (turn: number) => {
    const p: [number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * 2 * Math.PI;
      const [u, v] = [Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.36];
      p.push([x + u * Math.cos(turn) - v * Math.sin(turn), y + u * Math.sin(turn) + v * Math.cos(turn)]);
    }
    return p;
  };
  g.lineWidth = 0.05;
  g.lineCap = "butt";
  const [a, b] = [loop(Math.PI / 4), loop(-Math.PI / 4)];
  curve(g, a);
  // Over at two of the four crossings, under at the others.
  const cut = (p: [number, number][], from: number, to: number) => {
    g.globalCompositeOperation = "destination-out";
    g.lineWidth = 0.095;
    curve(g, p.slice(from, to));
    g.globalCompositeOperation = "source-over";
    g.lineWidth = 0.05;
    curve(g, p.slice(Math.max(0, from - 1), to + 1));
  };
  cut(b, 0, 41);
  cut(a, 5, 12);
  cut(a, 25, 32);
  g.beginPath();
  g.arc(x, y, r * 0.1, 0, 7);
  g.fill();
}

/** The tree in its ring: a trunk, boughs that fork, roots that mirror them. */
function tree(g: Pen, x: number, y: number, r: number): void {
  g.save();
  g.translate(x, y);
  g.lineWidth = r * 0.03;
  for (const k of [1, 0.8]) {
    g.beginPath();
    g.arc(0, 0, r * k, 0, 7);
    g.stroke();
  }
  const ring = 2 * Math.PI * r * 0.9;
  plait(
    g,
    ring,
    (u, v) => [Math.cos(u / (r * 0.9)) * (r * 0.9 + v), Math.sin(u / (r * 0.9)) * (r * 0.9 + v)],
    r * 0.05,
    r * 0.024,
  );
  g.lineCap = "round";
  const grow = (px: number, py: number, a: number, long: number, wide: number, n: number, leaves: boolean) => {
    const [qx, qy] = [px + Math.cos(a) * long, py + Math.sin(a) * long];
    if (Math.hypot(qx, qy) > r * 0.76) return;
    g.lineWidth = wide;
    g.beginPath();
    g.moveTo(px, py);
    g.quadraticCurveTo(px + Math.cos(a - 0.25) * long * 0.5, py + Math.sin(a - 0.25) * long * 0.5, qx, qy);
    g.stroke();
    if (n === 0) {
      if (leaves) leaf(g, qx, qy, a, r * 0.07);
      return;
    }
    const open = leaves ? 0.42 : 0.5;
    grow(qx, qy, a - open, long * 0.78, wide * 0.68, n - 1, leaves);
    grow(qx, qy, a + open, long * 0.78, wide * 0.68, n - 1, leaves);
    if (n % 2) grow(qx, qy, a, long * 0.7, wide * 0.6, n - 1, leaves);
  };
  g.lineWidth = r * 0.1;
  g.beginPath();
  g.moveTo(0, r * 0.24);
  g.lineTo(0, -r * 0.14);
  g.stroke();
  for (const a of [-1.57, -2.2, -0.94]) grow(0, -r * 0.12, a, r * 0.23, r * 0.055, 4, true);
  for (const a of [1.57, 2.3, 0.84]) grow(0, r * 0.22, a, r * 0.17, r * 0.045, 3, false);
  g.restore();
}

/** The tooling of a mat `w` by `d` units: one texture, its rows from the far edge to the near one. */
export function tooling(w: number, d: number): DataTexture {
  const k = Math.min(128, 2048 / w, 2048 / d);
  const [pw, ph] = [Math.max(4, Math.round(w * k)), Math.max(4, Math.round(d * k))];
  const c = document.createElement("canvas");
  c.width = pw;
  c.height = ph;
  const g = c.getContext("2d", { willReadFrequently: true }) as Pen;
  const read = () => g.getImageData(0, 0, pw, ph).data;
  g.setTransform(pw / w, 0, 0, ph / d, 0, 0);
  g.strokeStyle = "#fff";
  g.fillStyle = "#fff";

  // In gold.
  g.lineWidth = 0.02;
  g.strokeRect(OUTER, OUTER, w - 2 * OUTER, d - 2 * OUTER);
  g.lineWidth = 0.03;
  g.strokeRect(INNER, INNER, w - 2 * INNER, d - 2 * INNER);
  g.lineWidth = 0.011;
  g.strokeRect(INNER + 0.06, INNER + 0.06, w - 2 * INNER - 0.12, d - 2 * INNER - 0.12);
  const start = PLAIT + KNOT + 0.05;
  const [lw, ld] = [w - 2 * start, d - 2 * start];
  if (lw > 0.5 && ld > 0.5) {
    plait(g, lw, (u, v) => [start + u, PLAIT + v], 0.1, 0.042);
    plait(g, lw, (u, v) => [start + u, d - PLAIT + v], 0.1, 0.042);
    plait(g, ld, (u, v) => [PLAIT + v, start + u], 0.1, 0.042);
    plait(g, ld, (u, v) => [w - PLAIT + v, start + u], 0.1, 0.042);
  }
  for (const sx of [0, 1])
    for (const sy of [0, 1]) {
      const [x, y] = [sx ? w - PLAIT : PLAIT, sy ? d - PLAIT : PLAIT];
      const wide = KNOT + 0.03;
      g.clearRect(x - wide, y - wide, 2 * wide, 2 * wide);
      knot(g, x, y);
      // Scrolls along both sides of the corner, and a sprig on its diagonal.
      const [ix, iy] = [sx ? -1 : 1, sy ? -1 : 1];
      const [cx, cy] = [x + ix * (INNER - PLAIT + 0.1), y + iy * (INNER - PLAIT + 0.1)];
      const size = Math.min(1, d / 6) * 0.62;
      g.lineWidth = 0.028;
      g.lineCap = "round";
      const hand = ix * iy;
      scroll(g, cx, cy, Math.atan2(iy * 0.24, ix), size, hand);
      scroll(g, cx, cy, Math.atan2(iy, ix * 0.24), size, -hand);
      leaf(g, cx, cy, Math.atan2(iy, ix), size * 0.5);
    }
  const gold = read();

  // Pressed or sewn.
  g.clearRect(0, 0, w, d);
  g.lineCap = "round";
  g.lineWidth = 0.022;
  g.setLineDash([0.075, 0.05]);
  g.strokeRect(STITCH, STITCH, w - 2 * STITCH, d - 2 * STITCH);
  g.setLineDash([]);
  const r = Math.min(d * 0.36, w * 0.36, 2.1);
  tree(g, w / 2, d / 2, r);
  const pressed = read();

  const out = new Uint8Array(pw * ph * 2);
  for (let i = 0; i < pw * ph; i++) {
    out[i * 2] = gold[i * 4 + 3] as number;
    out[i * 2 + 1] = pressed[i * 4 + 3] as number;
  }
  const t = new DataTexture(out, pw, ph, RGFormat, UnsignedByteType);
  t.unpackAlignment = 1;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
