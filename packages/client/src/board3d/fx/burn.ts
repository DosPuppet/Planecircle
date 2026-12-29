/**
 * A card that burns away, takes shape or flashes (PLAN-AC): one patch on the material of a card's face, there from the
 * start (every card has the same program: none is compiled when the first creature dies). The fire starts at a point of the
 * card and eats its way out along a noise, its edge glowing in the color of the magic, the picture charred before it.
 */
import { Color, type MeshStandardMaterial, type Texture, Vector2, type WebGLProgramParametersWithUniforms } from "three";

export interface Burn {
  /** How much of the card is gone, from 0 (whole) to 1. */
  gone: { value: number };
  /** Where it starts, from the card's bottom left corner (0 to 1). */
  from: { value: Vector2 };
  edge: { value: Color };
  /** 1: the picture blackens before the fire (a death); 0: it only shines (light, a token taking shape). */
  char: { value: number };
  /** A light on the whole card (a blow, a landing). */
  flash: { value: Color };
}

const PATCH = "burn1";

export function burnable(material: MeshStandardMaterial, noise: Texture): Burn {
  const burn: Burn = {
    gone: { value: 0 },
    from: { value: new Vector2(0.5, 0.5) },
    edge: { value: new Color(0, 0, 0) },
    char: { value: 1 },
    flash: { value: new Color(0, 0, 0) },
  };
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      uGone: burn.gone,
      uBurnFrom: burn.from,
      uBurnEdge: burn.edge,
      uChar: burn.char,
      uFlash: burn.flash,
      uBurnNoise: { value: noise },
    });
    shader.fragmentShader = `uniform float uGone;
uniform vec2 uBurnFrom;
uniform vec3 uBurnEdge;
uniform float uChar;
uniform vec3 uFlash;
uniform sampler2D uBurnNoise;
${shader.fragmentShader.replace(
  "#include <opaque_fragment>",
  `outgoingLight += uFlash * (0.35 + 0.65 * diffuseColor.rgb);
#ifdef USE_MAP
if (uGone > 0.0) {
  vec4 bNoise = texture2D(uBurnNoise, vMapUv * 0.8 + uBurnFrom);
  float bAt = smoothstep(0.2, 0.8, bNoise.r * 0.6 + bNoise.g * 0.4) * 0.5 + distance(vMapUv, uBurnFrom) * 0.42 + bNoise.b * 0.08;
  float bLeft = bAt - uGone * 1.12;
  if (bLeft < 0.0) discard;
  float bHot = exp(-bLeft * 34.0) * smoothstep(0.0, 0.06, uGone);
  outgoingLight *= 1.0 - uChar * 0.93 * exp(-bLeft * 7.0) * smoothstep(0.0, 0.1, uGone);
  outgoingLight += uBurnEdge * (bHot * 5.0 + exp(-bLeft * 9.0) * 0.4 * smoothstep(0.0, 0.1, uGone));
}
#endif
#include <opaque_fragment>`,
)}`;
  };
  material.customProgramCacheKey = () => `${key}|${PATCH}`;
  return burn;
}
