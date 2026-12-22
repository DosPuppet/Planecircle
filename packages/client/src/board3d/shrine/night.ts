/**
 * The shrine's night (PLAN-Z): what its materials, its water and its mist share. Places are in diorama units (the world's
 * times `uUnit`: the scenery keeps the same proportions to the table on every screen). The moonlight reaches a place
 * through the clouds and through the boughs around the stage (their shadows sway on the deck and break the light into
 * shafts in the mist): `moonPass`, read from two textures, so its shadows are soft and cost one lookup each.
 */
import { type Texture, Vector3, Vector4 } from "three";
import { LAMPS_GLSL, LampField } from "../common/lamps";
import type { Noise } from "../common/noise";

/**
 * The moon's direction from the table: over the far left, about 36 degrees up. The camera looks down at the bay and sees
 * no sky; it sees the moon mirrored in the water, in the far left corner.
 */
export const MOON_DIR = new Vector3(-8.2, 17.4, -23).normalize();

/** Where the boughs' shadows lie on the deck's plane (x0, z0, width, depth), in diorama units. */
export const BOUGHS_AT = { x0: -13, z0: -10, w: 26, d: 20 };

export interface Night {
  lamps: LampField;
  /** The uniforms every patched shader shares (the same objects: set once a frame). */
  uniforms: ReturnType<typeof nightUniforms>;
}

function nightUniforms(noise: Noise, boughs: Texture, lamps: LampField) {
  return {
    ...lamps.uniforms,
    uTime: { value: 0 },
    uUnit: { value: 1 },
    uNoise: { value: noise.flat },
    uBoughs: { value: boughs },
    uBoughsAt: { value: new Vector4(BOUGHS_AT.x0, BOUGHS_AT.z0, 1 / BOUGHS_AT.w, 1 / BOUGHS_AT.d) },
    uMoonDir: { value: MOON_DIR.clone() },
    /** The water's level now (wet stones, rings around the posts). */
    uWaterY: { value: -0.6 },
  };
}

export function createNight(noise: Noise, boughs: Texture): Night {
  const lamps = new LampField();
  return { lamps, uniforms: nightUniforms(noise, boughs, lamps) };
}

export const NIGHT_GLSL = /* glsl */ `
uniform float uTime;
uniform float uUnit;
uniform sampler2D uNoise;
uniform sampler2D uBoughs;
uniform vec4 uBoughsAt;
uniform vec3 uMoonDir;
uniform float uWaterY;
${LAMPS_GLSL}
/** Clouds passing over the moon: the share of its light left at a place on the deck's plane. */
float cloudPass(vec2 q) {
  float c = texture2D(uNoise, q * 0.0085 + uTime * vec2(0.0031, 0.0019)).r;
  return mix(0.45, 1.0, smoothstep(0.66, 0.42, c));
}
/** The share of the moonlight that reaches a place: the clouds, the boughs swaying in the wind. */
float moonPass(vec3 p, float blur) {
  vec2 q = p.xz - uMoonDir.xz / uMoonDir.y * p.y;
  vec2 sway = texture2D(uNoise, q * 0.035 + uTime * vec2(0.021, 0.013)).rg - 0.5;
  vec2 uv = (q + sway * 0.55 - uBoughsAt.xy) * uBoughsAt.zw;
  return cloudPass(q) * textureLod(uBoughs, uv, blur).r;
}
`;
