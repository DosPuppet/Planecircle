/**
 * What the shrine adds to a standard material (PLAN-Z): the light of its lamps, the moon through the clouds and the
 * boughs, snow on what faces the sky (its edge broken, sparkling), stones wet above the water, leaves in the wind and the
 * light coming through them. One patch, chained after any earlier one; the materials of a kind share their program.
 */
import { type MeshStandardMaterial, ShaderChunk, type WebGLProgramParametersWithUniforms } from "three";
import { eachLamp } from "./lamps";
import { NIGHT_GLSL, type Night } from "./night";

export interface Surface {
  /** Its share of the lamps' light. */
  lamps?: number;
  /** How much of the clouds' and boughs' shadows it takes (0: the full moon always). */
  shade?: number;
  /** Snow on what faces the sky (0: none); `held`: the share of it a place holds (GLSL), 1 by default. */
  snow?: number;
  held?: string;
  /** Dark and glossy near the water (stones, sand, posts). */
  wet?: boolean;
  /** A light of its own: its color shown as it is, by this much (the cards). */
  own?: number;
  /** Light through it from behind (leaves, petals, paper). */
  through?: number;
  /** It sways: `aWind` says how much at each vertex. */
  wind?: boolean;
}

/** The place of the vertex, for a shader that has `transformed` (instances included). */
const PLACE = /* glsl */ `
vec4 pPlace = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
pPlace = instanceMatrix * pPlace;
#endif
vPlace = (modelMatrix * pPlace).xyz * uUnit;`;

/** Leaves and twigs in the wind: a slow lean that crosses the trees, a flutter of each. */
export const WIND_GLSL = /* glsl */ `
vec3 windAt(vec3 place, float amount) {
  float gust = 0.6 + 0.4 * sin(uTime * 0.37 + place.x * 0.21);
  float lean = sin(uTime * 0.9 + place.x * 0.7 + place.z * 0.5);
  float flutter = sin(uTime * 3.7 + place.x * 5.0 + place.y * 7.0) * 0.35;
  return vec3(lean + flutter, 0.35 * flutter, 0.45 * lean - flutter) * amount * gust;
}
`;

const fixed = (n: number) => n.toFixed(4);

export function surface<M extends MeshStandardMaterial>(material: M, night: Night, o: Surface = {}): M {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const lamps = o.lamps ?? 1;
  const shade = o.shade ?? 1;
  const snow = o.snow ?? 0;
  const through = o.through ?? 0;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, night.uniforms);
    const wind = o.wind ? "attribute float aWind;\n" : "";
    shader.vertexShader = `uniform float uUnit;\nuniform float uTime;\nvarying vec3 vPlace;\n${wind}${o.wind ? WIND_GLSL : ""}${shader.vertexShader.replace(
      "#include <project_vertex>",
      `${
        o.wind
          ? // Swaying in the place's axes: the instance's own turn undone.
            `{
  vec4 wPlace = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  wPlace = instanceMatrix * wPlace;
  #endif
  vec3 wMove = windAt((modelMatrix * wPlace).xyz * uUnit, aWind);
  #ifdef USE_INSTANCING
  mat3 wTurn = mat3(instanceMatrix);
  wMove = (wMove * wTurn) / vec3(dot(wTurn[0], wTurn[0]), dot(wTurn[1], wTurn[1]), dot(wTurn[2], wTurn[2]));
  #endif
  transformed += wMove;
}`
          : ""
      }${PLACE}\n#include <project_vertex>`,
    )}`;
    const begin = ShaderChunk.lights_fragment_begin.replace(
      "getDirectionalLightInfo( directionalLight, directLight );",
      `getDirectionalLightInfo( directionalLight, directLight );
		directLight.color *= mix(1.0, moonPass(vPlace, 1.8), ${fixed(shade)});`,
    );
    shader.fragmentShader = `varying vec3 vPlace;\n${NIGHT_GLSL}\n${shader.fragmentShader
      .replace(
        "#include <lights_physical_fragment>",
        `${snow > 0 ? snowGlsl(snow, o.held ?? "1.0") : ""}${o.wet ? WET_GLSL : ""}#include <lights_physical_fragment>`,
      )
      .replace("#include <lights_fragment_begin>", begin)
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
${lampsGlsl(lamps, through)}${o.own ? `reflectedLight.indirectDiffuse += material.diffuseContribution * ${fixed(o.own)};\n` : ""}${
  snow > 0 ? "totalEmissiveRadiance += sGlint * (reflectedLight.directDiffuse + 0.02);\n" : ""
}`,
      )}`;
  };
  const patch = `night|${lamps}|${shade}|${snow}|${o.held ?? ""}|${o.wet ? 1 : 0}|${o.own ?? 0}|${through}|${o.wind ? 1 : 0}`;
  material.customProgramCacheKey = () => `${key}|${patch}`;
  material.needsUpdate = true;
  return material;
}

/** The lamps within reach: a diffuse light that wraps a little around the shape, a highlight. */
function lampsGlsl(share: number, through: number): string {
  if (share <= 0) return "";
  return /* glsl */ `{
  vec3 lN = inverseTransformDirection(normal, viewMatrix);
  vec3 lV = normalize(cameraPosition * uUnit - vPlace);
  float lA = max(material.roughness * material.roughness, 0.012);
  float lA2 = lA * lA;
  vec3 lDiffuse = vec3(0.0);
  vec3 lSpecular = vec3(0.0);
  ${eachLamp(
    "solid",
    "vPlace.xz",
    `vec3 d = uLampAt[i].xyz - vPlace;
    float d2 = dot(d, d);
    float reach = uLampAt[i].w;
    if (d2 > reach * reach) continue;
    vec3 L = d * inversesqrt(d2 + 1e-4);
    vec3 light = uLampColor[i].rgb * lampFall(d2, reach);
    float nl = dot(lN, L);
    lDiffuse += light * max(0.0, (nl + 0.18) / 1.18)${through > 0 ? ` + light * max(0.0, -nl) * ${fixed(through)}` : ""};
    vec3 H = normalize(L + lV);
    float nh = max(dot(lN, H), 0.0);
    float q = nh * nh * (lA2 - 1.0) + 1.0;
    lSpecular += light * max(nl, 0.0) * lA2 / (12.57 * q * q * mix(0.35, 1.0, lA));`,
  )}
  reflectedLight.directDiffuse += lDiffuse * material.diffuseContribution * ${fixed(share)} * RECIPROCAL_PI;
  reflectedLight.directSpecular += lSpecular * material.specularColorBlended * ${fixed(share)};
}
`;
}

/** Snow lying on what faces the sky: its edge broken by a grain, its surface soft, a few crystals glinting. */
function snowGlsl(amount: number, held: string): string {
  return /* glsl */ `vec3 sGlint = vec3(0.0);
{
  vec3 sN = inverseTransformDirection(normal, viewMatrix);
  vec4 sNoise = texture2D(uNoise, vPlace.xz * 0.31 + vPlace.y * 0.13);
  float sGrain = sNoise.b * 0.55 + sNoise.g * 0.45;
  float sCover = smoothstep(0.34, 0.62, sN.y + (sGrain - 0.5) * 0.6) * ${fixed(amount)} * ${held};
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.62, 0.7, 0.82), vec3(0.84, 0.88, 0.94), sGrain), sCover);
  roughnessFactor = mix(roughnessFactor, 0.82, sCover);
  metalnessFactor = mix(metalnessFactor, 0.0, sCover);
  vec3 sSoft = normalize(vec3((sNoise.r - 0.5) * 0.5, 1.0, (sNoise.g - 0.5) * 0.5));
  normal = normalize(mix(normal, normalize((viewMatrix * vec4(sSoft, 0.0)).xyz), sCover * 0.75));
  float sCrystal = texture2D(uNoise, vPlace.xz * 0.83 + vPlace.y).a * texture2D(uNoise, vPlace.xz * 0.79 + uTime * 0.0006).a;
  sGlint = vec3(6.0) * smoothstep(0.86, 0.96, sCrystal) * sCover;
}
`;
}

/** Just above the water: darker, glossy. */
const WET_GLSL = /* glsl */ `{
  float wWet = (1.0 - smoothstep(0.02, 0.2, vPlace.y - uWaterY + (texture2D(uNoise, vPlace.xz * 0.4).b - 0.5) * 0.12));
  diffuseColor.rgb *= 1.0 - 0.55 * wWet;
  roughnessFactor = mix(roughnessFactor, 0.16, wWet);
}
`;
