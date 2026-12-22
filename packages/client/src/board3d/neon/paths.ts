/**
 * The ways through the city (PLAN-AA): the flying cars' lanes, the dragon's round, the koi's. Each is a curve laid out as a
 * row of a small table of places; what follows it is moved in its vertex shader, which reads the table by whole numbers,
 * and the processor reads the same table when a lamp must follow too.
 */
import { CatmullRomCurve3, DataTexture, FloatType, NearestFilter, RGBAFormat, Vector3 } from "three";

const N = 256;

export interface Way {
  points: [number, number, number][];
  /** It comes back to its start. */
  closed?: boolean;
}

export class Paths {
  private data: Float32Array;
  readonly lengths: number[];
  readonly texture: DataTexture;

  constructor(ways: Way[]) {
    this.data = new Float32Array(N * ways.length * 4);
    this.lengths = ways.map((w, row) => {
      const curve = new CatmullRomCurve3(
        w.points.map((p) => new Vector3(...p)),
        w.closed ?? false,
        "centripetal",
      );
      curve.arcLengthDivisions = 600;
      const p = new Vector3();
      for (let i = 0; i < N; i++) {
        curve.getPointAt(i / (N - 1), p);
        this.data.set([p.x, p.y, p.z, 1], (row * N + i) * 4);
      }
      return curve.getLength();
    });
    this.texture = new DataTexture(this.data, N, ways.length, RGBAFormat, FloatType);
    this.texture.minFilter = NearestFilter;
    this.texture.magFilter = NearestFilter;
    this.texture.needsUpdate = true;
  }

  /** The place at a share of a way (0 to 1, wrapped). */
  at(row: number, u: number, out: Vector3): Vector3 {
    const t = (u - Math.floor(u)) * (N - 1);
    const i = Math.min(N - 2, Math.floor(t));
    const f = t - i;
    const a = (row * N + i) * 4;
    const v = (k: number) => (this.data[a + k] as number) * (1 - f) + (this.data[a + 4 + k] as number) * f;
    return out.set(v(0), v(1), v(2));
  }

  dispose(): void {
    this.texture.dispose();
  }
}

export const PATHS_GLSL = /* glsl */ `
uniform highp sampler2D uPaths;
/** The place at a share of a way (wrapped). */
vec3 pathAt(int row, float u) {
  float t = fract(u) * ${(N - 1).toFixed(1)};
  int i = min(int(t), ${N - 2});
  return mix(texelFetch(uPaths, ivec2(i, row), 0).xyz, texelFetch(uPaths, ivec2(i + 1, row), 0).xyz, t - float(i));
}
`;
