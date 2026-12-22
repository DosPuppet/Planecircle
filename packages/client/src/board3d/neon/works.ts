/**
 * What the city is built with besides its walls (PLAN-AA): frames, boards, pipes, tanks, air conditioners, balconies, all
 * painted at their vertices (`kit.ts`, `Joinery`) and gathered in two meshes. Out in the city a light material: the baked
 * light, the lamps, the searchlights, a wet gleam. On our roof the standard one, which the scene's lights and their
 * shadows reach.
 */
import { Color, MeshStandardMaterial, ShaderMaterial, type WebGLProgramParametersWithUniforms } from "three";
import type { Paint } from "../common/kit";
import { eachLamp } from "../common/lamps";
import { AIR_GLSL, type Air } from "./air";
import type { Sheen } from "./sheen";
import { surface, type TrainLight } from "./surface";

const paint = (color: string, rough: number, metal = 0, glow = 0, cover = 1): Paint => ({
  color: new Color(color),
  rough,
  metal,
  glow,
  cover,
});

/** A color that gives light. */
export const lit = (color: string, glow: number): Paint => paint(color, 0.6, 0, glow, 0);

/** Someone, or something alive: its color, its own beat (0 to 1); the works' shader makes it move to it. */
export const alive = (color: string, beat: number): Paint => paint(color, 0.8, 0, 0, 2 + beat);

export const PAINTS = {
  black: paint("#0b0c10", 0.4, 0.3),
  steel: paint("#3b4048", 0.38, 0.85),
  dark: paint("#1b1e25", 0.45, 0.6),
  grey: paint("#6b6f78", 0.6, 0.2),
  white: paint("#b9bec6", 0.5, 0.1),
  concrete: paint("#4a4a4e", 0.85),
  rust: paint("#5a3526", 0.8, 0.3),
  wood: paint("#5b3a24", 0.7),
  green: paint("#1d3a24", 0.9),
  yellow: paint("#c98a12", 0.5, 0.1),
  red: paint("#9a1c1c", 0.5, 0.1),
  rubber: paint("#08080a", 0.9),
} satisfies Record<string, Paint>;

/**
 * The material of the city's works. `haze`: where no smog is marched after the scene (`smog.ts`). `route`: GLSL that
 * places what moves by itself (it changes `place` and `facing`, in the plan's units), with what it declares.
 */
export function cityworks(
  air: Air,
  eye: { value: unknown },
  o: { lamps: boolean; haze?: string; route?: { head: string; body: string; uniforms: Record<string, { value: unknown }> } },
): ShaderMaterial {
  const defines: Record<string, string> = {};
  if (o.lamps) defines.LAMPS = "";
  if (o.haze) defines.HAZE = "";
  return new ShaderMaterial({
    vertexShader: /* glsl */ `
attribute vec3 color;
attribute vec4 aFinish;
uniform float uUnit;
uniform float uTime;
varying vec3 vPlace;
varying vec3 vSide;
varying vec3 vPaint;
varying vec4 vFinish;
${o.route?.head ?? ""}
void main() {
  vec3 place = position;
  vec3 facing = normal;
  vPaint = color;
  vFinish = aFinish;
  if (aFinish.w > 1.5) {
    // Alive: it moves to its own beat.
    float beat = uTime * 5.2 + aFinish.w * 6.2832;
    place.y += 0.03 * abs(sin(beat));
    place.x += 0.02 * sin(beat * 0.5);
    vFinish.w = 0.0;
  }
  ${o.route?.body ?? ""}
  vec4 world = modelMatrix * vec4(place, 1.0);
  vPlace = world.xyz * uUnit;
  vSide = mat3(modelMatrix) * facing;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
    fragmentShader: /* glsl */ `
${AIR_GLSL}
${o.haze ?? ""}
uniform vec3 uEye;
varying vec3 vPlace;
varying vec3 vSide;
varying vec3 vPaint;
varying vec4 vFinish;
void main() {
  vec3 nrm = normalize(vSide);
  vec3 v = normalize(uEye - vPlace);
  float wet = vFinish.w * smoothstep(0.3, 0.8, nrm.y);
  float rough = mix(vFinish.x, 0.18, wet * 0.7);
  vec3 paint = vPaint * (1.0 - vFinish.y * 0.6) * (1.0 - 0.35 * wet) * (0.7 + 0.6 * texture2D(uNoise, vPlace.xz * 0.31 + vPlace.y * 0.17).g);
  vec3 light = glowAt(vPlace + nrm * 0.6) + beamsOn(vPlace, nrm) + skyOn(nrm) * 2.0;
  vec3 shine = vec3(0.0);
  #ifdef LAMPS
  ${eachLamp(
    "solid",
    "vPlace.xz",
    `vec3 d = uLampAt[i].xyz - vPlace;
    float d2 = dot(d, d);
    float reach = uLampAt[i].w;
    if (d2 > reach * reach) continue;
    vec3 L = d * inversesqrt(d2 + 1e-4);
    vec3 lamp = uLampColor[i].rgb * lampFall(d2, reach);
    light += lamp * max(0.0, dot(nrm, L) + 0.12) * 0.4;
    shine += lamp * pow(max(dot(nrm, normalize(L + v)), 0.0), mix(160.0, 8.0, rough)) * (1.0 - rough);`,
  )}
  #endif
  vec3 tint = mix(vec3(0.05), vPaint * 1.6 + 0.1, vFinish.y);
  float grazing = pow(1.0 - max(dot(nrm, v), 0.0), 4.0);
  vec3 mirror = reflect(-v, nrm);
  vec3 around = glowAt(vPlace + mirror * 1.7) + skyOn(mirror) * 2.4 * smoothstep(-0.3, 0.6, mirror.y);
  vec3 col = paint * light + shine * tint + around * (tint + grazing * 0.25) * (1.0 - rough) + vPaint * vFinish.z;
  #ifdef HAZE
  col = hazed(col, vPlace, uEye);
  #endif
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    uniforms: { ...air.uniforms, uEye: eye, ...o.route?.uniforms },
    defines,
  });
}

/** The material of what stands on our roof. */
export function metalwork(air: Air, sheen: Sheen, train: TrainLight): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: 0.8 });
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.vertexShader = `attribute vec4 aFinish;\nvarying vec4 vFinish;\n${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvFinish = aFinish;")}`;
    shader.fragmentShader = `varying vec4 vFinish;\n${shader.fragmentShader
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `vec3 fUp = inverseTransformDirection(normalize(vNormal), viewMatrix);
  float fWet = vFinish.w * smoothstep(0.3, 0.8, fUp.y);
  float roughnessFactor = mix(vFinish.x, 0.14, fWet * (0.45 + 0.5 * texture2D(uNoise, vPlace.xz * 0.4).r));
  diffuseColor.rgb *= 1.0 - 0.35 * fWet;`,
      )
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vFinish.y;")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += vColor.rgb * vFinish.z;")}`;
  };
  m.customProgramCacheKey = () => "city-metalwork";
  return surface(m, air, sheen, train);
}
