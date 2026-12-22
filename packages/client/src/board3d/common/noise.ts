/**
 * Noise for the dioramas' shaders (PLAN-Z, PLAN-AA): textures computed once on the CPU from a hash of integers, then
 * sampled by the shrine's mist, water, snow and clouds, and by the city's smog, clouds and wet roof. Never a hash of
 * floats inside a shader (`fract` of large products): it may round differently from one cell to the next, depending on the
 * graphics driver; neighboring cells then no longer agree on their shared corners, and the noise breaks into blocks
 * (PLAN-X's mist).
 */
import {
  Data3DTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from "three";

/** A hash of integers into [0, 1): 32-bit integer arithmetic, the same everywhere. */
export function hash(x: number, y: number, z = 0, seed = 0): number {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ Math.imul(seed, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** A pseudo-random sequence from a seed (the same scenery every time). */
export function sequence(seed: number): () => number {
  let i = 0;
  return () => hash(++i, seed, 7, 3);
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * One octave of gradient noise over a cube of `n` samples a side that tiles, `cells` lattice cells a side: about
 * [-1, 1]. `depth` 1: a flat tile.
 */
function octave(n: number, depth: number, cells: number, seed: number): Float32Array {
  const deep = depth > 1 ? cells : 1;
  const gradients = new Float32Array(cells * cells * deep * 3);
  for (let k = 0; k < deep; k++)
    for (let j = 0; j < cells; j++)
      for (let i = 0; i < cells; i++) {
        // A direction on the sphere (on the circle for a flat tile).
        const y = depth > 1 ? 2 * hash(i, j, k, seed) - 1 : 0;
        const a = 2 * Math.PI * hash(i, j, k, seed + 1);
        const r = Math.sqrt(1 - y * y);
        gradients.set([Math.cos(a) * r, Math.sin(a) * r, y], (k * cells * cells + j * cells + i) * 3);
      }
  const out = new Float32Array(n * n * depth);
  const at = (i: number, j: number, k: number, x: number, y: number, z: number) => {
    const g = ((k % deep) * cells * cells + (j % cells) * cells + (i % cells)) * 3;
    return (gradients[g] as number) * x + (gradients[g + 1] as number) * y + (gradients[g + 2] as number) * z;
  };
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  for (let w = 0; w < depth; w++) {
    const pz = (w * deep) / depth;
    const k = Math.floor(pz);
    const z = depth > 1 ? pz - k : 0;
    const c = fade(z);
    for (let v = 0; v < n; v++) {
      const py = (v * cells) / n;
      const j = Math.floor(py);
      const y = py - j;
      const b = fade(y);
      for (let u = 0; u < n; u++) {
        const px = (u * cells) / n;
        const i = Math.floor(px);
        const x = px - i;
        const a = fade(x);
        const near = mix(
          mix(at(i, j, k, x, y, z), at(i + 1, j, k, x - 1, y, z), a),
          mix(at(i, j + 1, k, x, y - 1, z), at(i + 1, j + 1, k, x - 1, y - 1, z), a),
          b,
        );
        const far =
          depth > 1
            ? mix(
                mix(at(i, j, k + 1, x, y, z - 1), at(i + 1, j, k + 1, x - 1, y, z - 1), a),
                mix(at(i, j + 1, k + 1, x, y - 1, z - 1), at(i + 1, j + 1, k + 1, x - 1, y - 1, z - 1), a),
                b,
              )
            : near;
        out[(w * n + v) * n + u] = mix(near, far, c);
      }
    }
  }
  return out;
}

/** Octaves summed (each half as strong as the last, twice as fine), stretched over [0, 1]. */
export function fractal(n: number, depth: number, cells: number, octaves: number, seed: number): Float32Array {
  const sum = new Float32Array(n * n * depth);
  for (let o = 0; o < octaves; o++) {
    const layer = octave(n, depth, cells << o, seed + o * 17);
    for (let i = 0; i < sum.length; i++) sum[i] = (sum[i] as number) + (layer[i] as number) * 0.5 ** o;
  }
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const v of sum) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let i = 0; i < sum.length; i++) sum[i] = ((sum[i] as number) - lo) / (hi - lo);
  return sum;
}

export interface Noise {
  /** A flat tile (256 px): slow clouds (R), others across them (G), fine grain (B), one random value per pixel (A). */
  flat: DataTexture;
  /** A cube of billows (64 px a side): the mist's. */
  volume: Data3DTexture;
  dispose(): void;
}

const FLAT = 256;
const VOLUME = 64;

export function createNoise(anisotropy = 4): Noise {
  const layers = [fractal(FLAT, 1, 4, 6, 11), fractal(FLAT, 1, 6, 5, 47), fractal(FLAT, 1, 32, 3, 83)] as const;
  const pixels = new Uint8Array(FLAT * FLAT * 4);
  for (let i = 0; i < FLAT * FLAT; i++) {
    for (const [c, layer] of layers.entries()) pixels[i * 4 + c] = Math.round((layer[i] as number) * 255);
    pixels[i * 4 + 3] = Math.floor(hash(i % FLAT, Math.floor(i / FLAT), 5, 29) * 256);
  }
  const flat = new DataTexture(pixels, FLAT, FLAT, RGBAFormat, UnsignedByteType);
  flat.generateMipmaps = true;
  flat.minFilter = LinearMipmapLinearFilter;
  flat.magFilter = LinearFilter;
  flat.anisotropy = anisotropy;

  const billows = fractal(VOLUME, VOLUME, 4, 3, 131);
  const cube = new Uint8Array(billows.length);
  for (let i = 0; i < cube.length; i++) cube[i] = Math.round((billows[i] as number) * 255);
  const volume = new Data3DTexture(cube, VOLUME, VOLUME, VOLUME);
  volume.format = RedFormat;
  volume.type = UnsignedByteType;
  volume.unpackAlignment = 1;
  volume.minFilter = LinearFilter;
  volume.magFilter = LinearFilter;
  volume.wrapR = RepeatWrapping;
  for (const t of [flat, volume]) {
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
    t.needsUpdate = true;
  }
  return {
    flat,
    volume,
    dispose() {
      flat.dispose();
      volume.dispose();
    },
  };
}
