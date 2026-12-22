/**
 * What the wet roof and the black glass of the battlefields share (PLAN-AA): the mirror of the city above them (`planar.ts`,
 * blurred by its own smaller copies), the clouds lit by the city where nothing stands in it, the drops' rings, and the
 * lines of light around the table (each battlefield's edge, the rails' tubes), solved as lines: no lamp for them.
 */
import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  RepeatWrapping,
  RGBAFormat,
  type Texture,
  UnsignedByteType,
  Vector4,
} from "three";
import { hash } from "../common/noise";
import { BEAMS } from "./air";
import type { NeonPlan } from "./plan";

/** Battlefields and columns of piles, at most (four players). */
const PANELS = 8;

/** The players' colors: yours, then the opponents'. */
const PLAYERS = ["#17d8ff", "#ff2f9c", "#ffa326", "#4dff88"] as const;

/** The tubes around our roof. */
export const sideColor = { left: "#12cfff", far: "#7a4dff", right: "#ff2f9c" } as const;

const RINGS = 256;

/** The rings drops make: how near its middle (R), the way out of it (G, B), when each falls (A). */
function ringMap(): DataTexture {
  const d = new Uint8Array(RINGS * RINGS * 4);
  const near = new Float32Array(RINGS * RINGS);
  for (let i = 0; i < 90; i++) {
    const cx = hash(i, 1, 3, 9) * RINGS;
    const cy = hash(i, 2, 3, 9) * RINGS;
    const r = 9 + 15 * hash(i, 3, 3, 9);
    const when = Math.floor(hash(i, 4, 3, 9) * 256);
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const l = Math.hypot(dx, dy);
        const share = 1 - l / r;
        const k = ((y + RINGS) % RINGS) * RINGS + ((x + RINGS) % RINGS);
        if (share <= (near[k] as number)) continue;
        near[k] = share;
        d.set(
          [
            Math.round(share * 255),
            Math.round((dx / Math.max(l, 1e-3)) * 127 + 128),
            Math.round((dy / Math.max(l, 1e-3)) * 127 + 128),
            when,
          ],
          k * 4,
        );
      }
  }
  return wrapped(d, RINGS);
}

/** Beads of water lying on glass: their slopes (R, G), how thick (B), one random value each (A). */
function beadMap(): DataTexture {
  const n = 512;
  const height = new Float32Array(n * n);
  const which = new Uint8Array(n * n);
  for (let i = 0; i < 700; i++) {
    const cx = hash(i, 1, 5, 9) * n;
    const cy = hash(i, 2, 5, 9) * n;
    const r = 1.6 + 8 * hash(i, 3, 5, 9) ** 4;
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const d2 = ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) / (r * r);
        if (d2 >= 1) continue;
        const k = ((y + n) % n) * n + ((x + n) % n);
        const h = Math.sqrt(1 - d2) * r;
        if (h <= (height[k] as number)) continue;
        height[k] = h;
        which[k] = Math.floor(hash(i, 4, 5, 9) * 256);
      }
  }
  const at = (x: number, y: number) => height[((y + n) % n) * n + ((x + n) % n)] as number;
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = y * n + x;
      const clip = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
      d.set(
        [
          clip(127.5 + (at(x + 1, y) - at(x - 1, y)) * 62),
          clip(127.5 + (at(x, y + 1) - at(x, y - 1)) * 62),
          clip((height[k] as number) * 60),
          which[k] as number,
        ],
        k * 4,
      );
    }
  return wrapped(d, n);
}

function wrapped(d: Uint8Array, n: number): DataTexture {
  const t = new DataTexture(d, n, n, RGBAFormat, UnsignedByteType);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export interface Sheen {
  uniforms: ReturnType<typeof sheenUniforms>;
  /** The lines of light where a plan lays them. */
  lay(plan: NeonPlan): void;
  dispose(): void;
}

function sheenUniforms(rings: DataTexture, beads: DataTexture) {
  return {
    uReflect: { value: null as Texture | null },
    uReflectMatrix: { value: new Matrix4() },
    uRings: { value: rings },
    uBeads: { value: beads },
    /** The panels (x0, z0, x1, z1), their color. */
    uPanelAt: { value: Array.from({ length: PANELS }, () => new Vector4()) },
    uPanelColor: { value: Array.from({ length: PANELS }, () => new Color(0, 0, 0)) },
    uPanels: { value: 0 },
    /** The rails' tubes: our roof's sides (x0, z0, x1, z1), the color of the left, the far and the right one. */
    uRails: { value: new Vector4() },
    uRailColor: { value: [new Color(sideColor.left), new Color(sideColor.far), new Color(sideColor.right)] },
    /** The clouds' light: over the horizon, overhead. */
    uCloudLow: { value: new Color("#b04ab8") },
    uCloudHigh: { value: new Color("#16224a") },
  };
}

export function createSheen(): Sheen {
  const rings = ringMap();
  const beads = beadMap();
  const uniforms = sheenUniforms(rings, beads);
  return {
    uniforms,
    lay(plan) {
      let n = 0;
      for (const list of [plan.mats, plan.piles])
        list.forEach((b, i) => {
          if (n >= PANELS || b.x1 - b.x0 <= 0) return;
          (uniforms.uPanelAt.value[n] as Vector4).set(b.x0, b.z0, b.x1, b.z1);
          (uniforms.uPanelColor.value[n] as Color).set(PLAYERS[i % PLAYERS.length] as string);
          n++;
        });
      uniforms.uPanels.value = n;
      const { roof } = plan;
      uniforms.uRails.value.set(roof.x0 + 0.1, roof.z0 + 0.1, roof.x1 - 0.1, roof.z1 - 0.05);
    },
    dispose() {
      rings.dispose();
      beads.dispose();
    },
  };
}

/** Needs `AIR_GLSL` before it. */
export const SHEEN_GLSL = /* glsl */ `
uniform sampler2D uReflect;
uniform mat4 uReflectMatrix;
uniform sampler2D uRings;
uniform sampler2D uBeads;
uniform vec4 uPanelAt[${PANELS}];
uniform vec3 uPanelColor[${PANELS}];
uniform int uPanels;
uniform vec4 uRails;
uniform vec3 uRailColor[3];
uniform vec3 uCloudLow;
uniform vec3 uCloudHigh;

/** The clouds over the city, seen from a place along a way up: lit from under, the searchlights' spots on them. */
vec3 cloudsAt(vec3 p, vec3 r) {
  float up = max(r.y, 0.08);
  vec2 at = p.xz + r.xz / up * 60.0;
  float a = texture2D(uNoise, at * 0.0042 + uTime * vec2(0.0011, 0.0006)).r;
  float b = texture2D(uNoise, at * 0.011 - uTime * vec2(0.0016, 0.0008)).g;
  float thick = smoothstep(0.36, 0.66, a * 0.6 + b * 0.4);
  vec3 col = mix(uCloudHigh, uCloudLow, thick * (1.15 - 0.6 * up));
  for (int i = 0; i < ${BEAMS}; i++) {
    float rise = max(uBeamTo[i].y, 0.2);
    vec2 d = at - (uBeamAt[i].xz + uBeamTo[i].xz / rise * (60.0 - uBeamAt[i].y));
    col += uBeamColor[i] * exp(-dot(d, d) * 0.012) * (0.04 + 0.1 * thick);
  }
  return col;
}

/** The mirror's image for a place (the world's units), blurred (\`lod\`), the clouds behind it. */
vec3 mirrored(vec3 world, vec3 p, vec3 r, float lod) {
  vec4 at = uReflectMatrix * vec4(world, 1.0);
  vec4 seen = textureLod(uReflect, at.xy / at.w, lod);
  // (A screen's glare held back: the cards lie on it.)
  vec3 held = seen.rgb / (1.0 + 0.3 * max(seen.r, max(seen.g, seen.b)));
  return held + cloudsAt(p, r) * (1.0 - clamp(seen.a, 0.0, 1.0));
}

/** The slope of the rings the rain draws on standing water. */
vec2 ringsAt(vec2 p, float t) {
  vec2 slope = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float k = float(i);
    vec4 d = texture2D(uRings, p * (0.42 + 0.17 * k) + vec2(0.37, 0.71) * k + floor(t * 0.5 + 0.5 * k) * vec2(0.31, 0.17));
    float life = fract(d.a + t * 1.4 + 0.4 * k);
    float ring = life - 1.0 + d.r;
    slope += (d.gb * 2.0 - 1.0) * d.r * max(0.0, 1.0 - life) * sin(clamp(ring * 9.0, 0.0, 3.0) * 3.1416);
  }
  return slope;
}

/** How far a place is from a panel's edge (under 0: on it), its corners cut. */
float panelEdge(vec2 p, vec4 b, float cut) {
  vec2 q = abs(p - 0.5 * (b.xy + b.zw)) - 0.5 * (b.zw - b.xy);
  return max(max(q.x, q.y), (q.x + q.y + cut) * 0.7071);
}

/** What the lines of light around the table shed on something lying flat there. */
vec3 linesOn(vec2 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < uPanels; i++) {
    float d = max(panelEdge(p, uPanelAt[i], 0.42), 0.0);
    if (d < 1.6) sum += uPanelColor[i] * 0.022 / (d * d + 0.035) * (1.0 - d / 1.6);
  }
  vec3 side = vec3(p.x - uRails.x, p.y - uRails.y, uRails.z - p.x);
  vec3 lit = 0.1 / (side * side + 0.09) * max(vec3(0.0), 1.0 - side / 3.2);
  return sum + uRailColor[0] * lit.x + uRailColor[1] * lit.y + uRailColor[2] * lit.z;
}
`;
