/**
 * What the tavern's materials share (PLAN-AB): its clock and its lights. The hearth, a light of its own that three.js
 * knows nothing about: three places in its flames, each breathing at its own pace, whose shadows on the table and on the
 * floor were baked when the hall was built (`shadows.ts`), so they dance without a shadow map drawn again. The candles
 * and lanterns, lamps of the shared field (`common/lamps.ts`), their shadows baked with the hearth's. The moon, the
 * scene's own light, through the panes of the hall's high windows. Places are in the plan's units (the world's times
 * `uUnit`).
 */
import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  type MeshStandardMaterial,
  RedFormat,
  ShaderChunk,
  type Texture,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { eachLamp, LAMPS_GLSL, LampField } from "../common/lamps";
import type { Noise } from "../common/noise";

/** Towards the moon: from the far right, about 41 degrees up. */
export const MOON_DIR = new Vector3(0.62, 0.66, -0.42).normalize();

/** Where the windows' light falls on the table's plane (x0, z0, width, depth), and its texture's size. */
const PANES = { x0: -5, z0: -10, w: 18, d: 18, size: 1024 } as const;

export interface Room {
  lamps: LampField;
  uniforms: ReturnType<typeof roomUniforms>;
  dispose(): void;
}

/**
 * The light of the hall's windows on the table's plane: tall, pointed, side by side, glazed in small lozenges held by
 * lead. Their tops fall the furthest from the wall.
 */
function panesTexture(): DataTexture {
  const { x0, z0, w, size } = PANES;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, size);
  const k = size / w;
  const flat = Math.hypot(MOON_DIR.x, MOON_DIR.z);
  // Along the light's way on the table, and along the wall.
  const v = [-MOON_DIR.x / flat, -MOON_DIR.z / flat] as const;
  const u = [0.42, 0.91] as const;
  for (let i = 0; i < 5; i++) {
    const s = -4.9 + i * 2.75;
    const at = [4.1 + s * u[0], -0.6 + s * u[1]] as const;
    g.save();
    g.setTransform(k * u[0], k * u[1], k * v[0], k * v[1], (at[0] - x0) * k, (at[1] - z0) * k);
    const half = 0.86;
    const long = 2.5;
    g.beginPath();
    g.moveTo(-half, -long);
    g.lineTo(half, -long);
    g.lineTo(half, long * 0.62);
    g.quadraticCurveTo(half, long * 1.05, 0, long * 1.3);
    g.quadraticCurveTo(-half, long * 1.05, -half, long * 0.62);
    g.closePath();
    g.clip();
    g.fillStyle = "#fff";
    g.fillRect(-3, -4, 6, 8);
    g.strokeStyle = "#000";
    g.lineWidth = 0.05;
    g.beginPath();
    for (let n = -14; n <= 14; n++) {
      g.moveTo(n * 0.43 - 6, -6 * 1.35);
      g.lineTo(n * 0.43 + 6, 6 * 1.35);
      g.moveTo(n * 0.43 + 6, -6 * 1.35);
      g.lineTo(n * 0.43 - 6, 6 * 1.35);
    }
    g.stroke();
    // The mullion, the crossbars.
    g.lineWidth = 0.13;
    g.beginPath();
    g.moveTo(0, -4);
    g.lineTo(0, 4);
    for (const y of [-0.95, 0.75]) {
      g.moveTo(-2, y);
      g.lineTo(2, y);
    }
    g.stroke();
    g.restore();
  }
  const from = g.getImageData(0, 0, size, size).data;
  const lit = new Uint8Array(size * size);
  for (let i = 0; i < lit.length; i++) lit[i] = from[i * 4] as number;
  const t = new DataTexture(lit, size, size, RedFormat, UnsignedByteType);
  t.unpackAlignment = 1;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

function roomUniforms(noise: Noise, panes: DataTexture, lamps: LampField, wood: Texture | null, stone: Texture | null) {
  return {
    ...lamps.uniforms,
    /** The lamps before this one do not move: their shadows are baked. */
    uFixed: { value: 0 },
    uTime: { value: 0 },
    uUnit: { value: 1 },
    uNoise: { value: noise.flat },
    uPanes: { value: panes },
    uPanesAt: { value: new Vector4(PANES.x0, PANES.z0, 1 / PANES.w, 1 / PANES.d) },
    uMoonDir: { value: MOON_DIR.clone() },
    /** The hearth's light: where it is, which way its mouth looks, its color, how strong each of its three places is. */
    uFireAt: { value: new Vector3() },
    uFireOut: { value: new Vector2(1, 0) },
    uFireColor: { value: new Color(1, 0.4, 0.1) },
    uFireNow: { value: new Vector3(1 / 3, 1 / 3, 1 / 3) },
    /** What each of the hearth's places (rgb) and the lamps (a) see of the table and of the floor; where these maps lie. */
    uTableSeen: { value: null as Texture | null },
    uTableAt: { value: new Vector4() },
    uFloorSeen: { value: null as Texture | null },
    uFloorAt: { value: new Vector4() },
    /** The table's top (x0, z0, x1, z1), its height, the floor's. */
    uTable: { value: new Vector4() },
    uLevels: { value: new Vector2() },
    /** Grain for what is painted. */
    uWood: { value: wood },
    uStone: { value: stone },
  };
}

export function createRoom(noise: Noise, wood: Texture | null, stone: Texture | null): Room {
  const lamps = new LampField();
  const panes = panesTexture();
  return {
    lamps,
    uniforms: roomUniforms(noise, panes, lamps, wood, stone),
    dispose() {
      lamps.dispose();
      panes.dispose();
    },
  };
}

export const ROOM_GLSL = /* glsl */ `
uniform float uTime;
uniform float uUnit;
uniform sampler2D uNoise;
uniform sampler2D uPanes;
uniform vec4 uPanesAt;
uniform vec3 uMoonDir;
uniform vec3 uFireAt;
uniform vec2 uFireOut;
uniform vec3 uFireColor;
uniform vec3 uFireNow;
uniform sampler2D uTableSeen;
uniform vec4 uTableAt;
uniform vec4 uTable;
uniform vec2 uLevels;
uniform int uFixed;
${LAMPS_GLSL}
/** Where the moonlight that passes through a place comes down on the table's plane. */
vec2 moonFoot(vec3 p) {
  return p.xz - uMoonDir.xz / uMoonDir.y * p.y;
}
/** What the clouds passing leave of the moonlight. */
float cloudsAt(vec2 foot) {
  return mix(0.45, 1.0, smoothstep(0.68, 0.44, texture2D(uNoise, foot * 0.006 + uTime * vec2(0.0035, 0.0021)).r));
}
/** What the windows' panes let through. */
float panesAt(vec2 foot, float blur) {
  return textureLod(uPanes, (foot - uPanesAt.xy) * uPanesAt.zw, blur).r;
}
/** The share of the moonlight that reaches a place; none under the great table. */
float moonPass(vec3 p, float blur) {
  vec2 foot = moonFoot(p);
  if (p.y < uLevels.x - 0.02) {
    vec2 top = foot + uMoonDir.xz / uMoonDir.y * uLevels.x;
    if (all(greaterThan(top, uTable.xy)) && all(lessThan(top, uTable.zw))) return 0.0;
  }
  return cloudsAt(foot) * panesAt(foot, blur);
}
/** Where the line from the hearth through a place meets a plane under both. */
vec2 fireFoot(vec3 p, float level) {
  float k = (uFireAt.y - level) / max(uFireAt.y - p.y, 0.25);
  return uFireAt.xz + (p.xz - uFireAt.xz) * k;
}
/** The hearth's light where nothing hides it: its way (xyz), its strength (w). */
vec4 fireFrom(vec3 p) {
  vec3 d = uFireAt - p;
  float d2 = dot(d, d);
  vec3 l = d * inversesqrt(d2);
  float open = smoothstep(-0.12, 0.42, dot(-l.xz, uFireOut));
  return vec4(l, open / (2.5 + 0.1 * d2));
}
/** What the table hides of the hearth from what stands beyond it, lower: where the light's line leaves its top. */
float overTable(vec3 p) {
  vec2 way = p.xz - uFireAt.xz;
  way += vec2(way.x < 0.0 ? -1e-3 : 1e-3, way.y < 0.0 ? -1e-3 : 1e-3);
  vec2 a = (uTable.xy - uFireAt.xz) / way;
  vec2 b = (uTable.zw - uFireAt.xz) / way;
  vec2 lo = min(a, b);
  vec2 hi = max(a, b);
  float from = max(lo.x, lo.y);
  float to = min(hi.x, hi.y);
  if (from >= min(to, 1.0) || to <= 0.0) return 1.0;
  return smoothstep(uLevels.x - 0.3, uLevels.x + 0.02, mix(uFireAt.y, p.y, min(to, 1.0)));
}
`;

const PLACE = /* glsl */ `
vec4 pPlace = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
pPlace = instanceMatrix * pPlace;
#endif
vPlace = (modelMatrix * pPlace).xyz * uUnit;`;

export interface Dress {
  /** Its share of the lamps' light. */
  lamps?: number;
  /** How much the panes and the clouds cut its moonlight. */
  shade?: number;
  /** Its share of the hearth's light. */
  fire?: number;
  /** It lies on the table or on the floor, where the flames cast shadows; none: it stands in the hall. */
  plane?: "table" | "floor";
  /** How deep these shadows are on it. */
  cast?: number;
  /** A light of its own: its color shown as it is, by this much (the cards). */
  own?: number;
}

const fixed = (n: number) => n.toFixed(4);

/** The room's lights added to a standard material: one patch, chained after any earlier one. */
export function dress<M extends MeshStandardMaterial>(material: M, room: Room, o: Dress = {}): M {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const lamps = o.lamps ?? 1;
  const shade = o.shade ?? 1;
  const fire = o.fire ?? 1;
  const cast = o.cast ?? 1;
  const seen =
    o.plane === "table"
      ? "texture2D(uTableSeen, (fireFoot(vPlace, uLevels.x) - uTableAt.xy) * uTableAt.zw)"
      : o.plane === "floor"
        ? "texture2D(uFloorSeen, (vPlace.xz - uFloorAt.xy) * uFloorAt.zw)"
        : "vec4(vec3(overTable(vPlace)), 1.0)";
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, room.uniforms);
    const declared = shader.vertexShader.includes("uniform float uUnit;") ? "" : "uniform float uUnit;\n";
    shader.vertexShader = `${declared}varying vec3 vPlace;\n${shader.vertexShader.replace("#include <project_vertex>", `${PLACE}\n#include <project_vertex>`)}`;
    const begin = ShaderChunk.lights_fragment_begin.replace(
      "getDirectionalLightInfo( directionalLight, directLight );",
      `getDirectionalLightInfo( directionalLight, directLight );
		directLight.color *= mix(1.0, moonPass(vPlace, 1.0), ${fixed(shade)});`,
    );
    const floor = o.plane === "floor" ? "uniform sampler2D uFloorSeen;\nuniform vec4 uFloorAt;\n" : "";
    shader.fragmentShader = `varying vec3 vPlace;\n${ROOM_GLSL}\n${floor}${shader.fragmentShader
      .replace("#include <lights_fragment_begin>", begin)
      .replace(
        "#include <lights_fragment_end>",
        /* glsl */ `#include <lights_fragment_end>
{
  vec3 lN = inverseTransformDirection(normal, viewMatrix);
  vec3 lV = normalize(cameraPosition * uUnit - vPlace);
  float lA = max(material.roughness * material.roughness, 0.02);
  float lA2 = lA * lA;
  vec4 lSeen = mix(vec4(1.0), ${seen}, ${fixed(cast)});
  vec3 lDiffuse = vec3(0.0);
  vec3 lSpecular = vec3(0.0);
  // The hearth.
  {
    vec4 from = fireFrom(vPlace);
    vec3 light = uFireColor * (from.w * dot(lSeen.rgb, uFireNow) * ${fixed(fire)});
    float nl = max(0.0, (dot(lN, from.xyz) + 0.1) / 1.1);
    vec3 H = normalize(from.xyz + lV);
    float nh = max(dot(lN, H), 0.0);
    // (A wide light: its gleam is never as sharp as a flame's.)
    float wide = min(1.0, lA + 0.1);
    float w2 = wide * wide;
    float q = nh * nh * (w2 - 1.0) + 1.0;
    lDiffuse += light * nl;
    lSpecular += light * nl * w2 / (12.57 * q * q * mix(0.35, 1.0, wide));
  }
  // The candles and lanterns.
  ${
    lamps > 0
      ? eachLamp(
          "solid",
          "vPlace.xz",
          `vec3 d = uLampAt[i].xyz - vPlace;
    float d2 = dot(d, d);
    float reach = uLampAt[i].w;
    if (d2 > reach * reach) continue;
    vec3 L = d * inversesqrt(d2 + 1e-4);
    vec3 light = uLampColor[i].rgb * (lampFall(d2, reach) * (i < uFixed ? lSeen.a : 1.0) * ${fixed(lamps)});
    float nl = max(0.0, ${o.plane ? "dot(lN, L)" : "(dot(lN, L) + 0.2) / 1.2"});
    lDiffuse += light * nl;
    vec3 H = normalize(L + lV);
    float nh = max(dot(lN, H), 0.0);
    float q = nh * nh * (lA2 - 1.0) + 1.0;
    lSpecular += light * nl * lA2 / (12.57 * q * q * mix(0.35, 1.0, lA));`,
        )
      : ""
  }
  reflectedLight.directDiffuse += lDiffuse * material.diffuseContribution * RECIPROCAL_PI;
  reflectedLight.directSpecular += lSpecular * material.specularColorBlended;
}
${o.own ? `reflectedLight.indirectDiffuse += material.diffuseContribution * ${fixed(o.own)};\n` : ""}`,
      )}`;
  };
  const patch = `room|${lamps}|${shade}|${fire}|${o.plane ?? ""}|${cast}|${o.own ?? 0}`;
  material.customProgramCacheKey = () => `${key}|${patch}`;
  material.needsUpdate = true;
  return material;
}
