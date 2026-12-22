/**
 * What the neon city adds to the standard materials of our roof and to the cards (PLAN-AA): its lamps, the lines of light
 * around the table, the drones' beams, and the maglev's windows: as the train goes by, each window throws its patch of
 * light across the deck, cut by its pillars and by the posts of the rail. One patch, chained after any earlier one.
 */
import type { MeshStandardMaterial, WebGLProgramParametersWithUniforms } from "three";
import { lampsGlsl } from "../common/lamps";
import { AIR_GLSL, type Air, SPOTS } from "./air";
import { SHEEN_GLSL, type Sheen } from "./sheen";

export interface Surface {
  /** Its share of the lamps' light. */
  lamps?: number;
  /** Its share of the lines of light around the table. */
  lines?: number;
  /** A light of its own: its color shown as it is, by this much (the cards). */
  own?: number;
}

const PLACE = /* glsl */ `
vec4 pPlace = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
pPlace = instanceMatrix * pPlace;
#endif
vPlace = (modelMatrix * pPlace).xyz * uUnit;`;

/** The train's windows: their pitch along it, how much of it is open. */
export const WINDOW = { pitch: 0.62, open: 0.74 } as const;

/** Needs `AIR_GLSL` and `SHEEN_GLSL` before it. */
export const ROOF_GLSL = /* glsl */ `
uniform vec4 uSpotAt[${SPOTS}];
uniform vec3 uSpotTo[${SPOTS}];
uniform vec3 uSpotColor[${SPOTS}];
/** The train: its windows' plane (x), their height, its head and its tail (z). */
uniform vec4 uTrain;
uniform vec3 uTrainColor;

/** The drones' beams on something at a place. */
vec3 spotsOn(vec3 p, vec3 n) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${SPOTS}; i++) {
    vec3 d = p - uSpotAt[i].xyz;
    float along = dot(d, uSpotTo[i]);
    if (along <= 0.0) continue;
    float off = length(d - uSpotTo[i] * along) / (along * uSpotAt[i].w);
    sum += uSpotColor[i] * smoothstep(1.0, 0.55, off) * (0.75 + 0.25 * smoothstep(0.4, 0.75, off)) * max(0.0, -dot(n, normalize(d))) / (0.3 + along * along);
  }
  return sum;
}

/** The passing train's light at a place: its whole length, then each window's patch. */
vec3 trainOn(vec3 p, vec3 n) {
  if (uTrainColor.r <= 0.0) return vec3(0.0);
  float dx = p.x - uTrain.x;
  if (dx < 0.02) return vec3(0.0);
  float h = uTrain.y - p.y;
  float d = sqrt(dx * dx + h * h);
  vec3 way = vec3(-dx, h, 0.0) / d;
  float glow = max(0.0, dot(n, way) * 0.8 + 0.12) * (atan((uTrain.w - p.z) / d) - atan((uTrain.z - p.z) / d)) / (d + 0.25);
  // A ceiling lamp every other window; the nearest one, and its neighbor.
  float pitch = ${(WINDOW.pitch * 2).toFixed(3)};
  float at = (p.z - uTrain.z) / pitch;
  float patches = 0.0;
  for (int i = 0; i < 2; i++) {
    float k = clamp(floor(at) + float(i), 0.0, floor((uTrain.w - uTrain.z) / pitch) - 1.0) + 0.5;
    vec3 lamp = vec3(uTrain.x - 0.34, uTrain.y + 0.22, uTrain.z + k * pitch);
    vec3 l = lamp - p;
    float f = dx / (dx + 0.34);
    vec2 c = vec2(p.z + l.z * f, p.y + l.y * f);
    float w = (c.x - uTrain.z) / ${WINDOW.pitch.toFixed(3)};
    float soft = 0.05 + 0.03 * dx;
    float through = smoothstep(${(WINDOW.open / 2).toFixed(3)} + soft, ${(WINDOW.open / 2).toFixed(3)} - soft, abs(fract(w) - 0.5)) * smoothstep(0.2 + soft, 0.2 - soft, abs(c.y - uTrain.y));
    // The rail between: its posts, its tube.
    float g = (p.x - uRails.x) / l.x * -1.0;
    if (g > 0.0) {
      vec2 r = vec2(p.z + l.z * g, p.y + l.y * g);
      float post = abs(fract(r.x / 1.3) - 0.5) * 1.3;
      through *= 1.0 - 0.85 * smoothstep(0.035 + soft * 0.3, 0.02, post) * step(r.y, 0.28);
    }
    patches += through * max(0.0, dot(n, normalize(l))) / (0.5 + dot(l, l));
  }
  return uTrainColor * (glow * 0.4 + patches * 27.0);
}
`;

export function surface<M extends MeshStandardMaterial>(
  material: M,
  air: Air,
  sheen: Sheen,
  train: TrainLight,
  o: Surface = {},
): M {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const lamps = o.lamps ?? 1;
  const lines = o.lines ?? 1;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, air.uniforms, sheen.uniforms, train);
    shader.vertexShader = `uniform float uUnit;\nvarying vec3 vPlace;\n${shader.vertexShader.replace("#include <project_vertex>", `${PLACE}\n#include <project_vertex>`)}`;
    shader.fragmentShader = `varying vec3 vPlace;\n${AIR_GLSL}\n${SHEEN_GLSL}\n${ROOF_GLSL}\n${shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
${lampsGlsl(lamps, 0)}{
  vec3 rN = inverseTransformDirection(normal, viewMatrix);
  vec3 rLight = spotsOn(vPlace, rN) + trainOn(vPlace, rN);
  ${lines > 0 ? `rLight += linesOn(vPlace.xz) * max(0.0, rN.y) * exp(-max(vPlace.y, 0.0) * 3.0) * ${lines.toFixed(3)};` : ""}
  reflectedLight.directDiffuse += rLight * material.diffuseContribution;
}
${o.own ? `reflectedLight.indirectDiffuse += material.diffuseContribution * ${o.own.toFixed(4)};\n` : ""}`,
    )}`;
  };
  material.customProgramCacheKey = () => `${key}|city|${lamps}|${lines}|${o.own ?? 0}`;
  material.needsUpdate = true;
  return material;
}

/** The train's light: where it is, its color (black: none passing). */
export interface TrainLight {
  [name: string]: { value: unknown };
}
