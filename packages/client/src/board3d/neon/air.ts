/**
 * What the neon city's shaders share (PLAN-AA): its clock, its lamps, its baked light (`glow.ts`), its searchlights, the
 * wet deck's own lights, and the dice: random values read from a small texture by whole numbers (never a hash of floats
 * in a shader: `noise.ts` says why). Places are in the plan's units (the world's times `uUnit`).
 */
import { Color, DataTexture, NearestFilter, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector3, Vector4 } from "three";
import { LAMPS_GLSL, LampField } from "../common/lamps";
import { hash, type Noise } from "../common/noise";
import { GLOW_GLSL, GlowVolume } from "./glow";

/** The searchlights rising from the streets. */
export const BEAMS = 4;
/** The lights that sweep the deck from above (the drones'). */
export const SPOTS = 3;
const DICE = 64;

/** The neon palette: magenta, cyan, violet, amber, acid green, hot pink. */
export const NEON = ["#ff2bd6", "#22e4ff", "#8b5cff", "#ffa420", "#5dff6a", "#ff3f5f"] as const;

export interface Air {
  lamps: LampField;
  glow: GlowVolume;
  uniforms: ReturnType<typeof airUniforms>;
  dispose(): void;
}

function diceTexture(): DataTexture {
  const d = new Uint8Array(DICE * DICE * 4);
  for (let i = 0; i < DICE * DICE; i++)
    for (let c = 0; c < 4; c++) d[i * 4 + c] = Math.floor(hash(i % DICE, Math.floor(i / DICE), c, 77) * 256);
  const t = new DataTexture(d, DICE, DICE, RGBAFormat, UnsignedByteType);
  t.minFilter = NearestFilter;
  t.magFilter = NearestFilter;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

function airUniforms(noise: Noise, dice: DataTexture, lamps: LampField, glow: GlowVolume) {
  return {
    ...lamps.uniforms,
    ...glow.uniforms,
    uTime: { value: 0 },
    uUnit: { value: 1 },
    uNoise: { value: noise.flat },
    uDice: { value: dice },
    /** The searchlights: their lamp (its slope in w), where they point, their color. */
    uBeamAt: { value: Array.from({ length: BEAMS }, () => new Vector4(0, -100, 0, 0.1)) },
    uBeamTo: { value: Array.from({ length: BEAMS }, () => new Vector3(0, 1, 0)) },
    uBeamColor: { value: Array.from({ length: BEAMS }, () => new Color(0, 0, 0)) },
    /** The lights over the deck: their lamp (its slope in w), where they point, their color. */
    uSpotAt: { value: Array.from({ length: SPOTS }, () => new Vector4(0, -100, 0, 0.3)) },
    uSpotTo: { value: Array.from({ length: SPOTS }, () => new Vector3(0, -1, 0)) },
    uSpotColor: { value: Array.from({ length: SPOTS }, () => new Color(0, 0, 0)) },
  };
}

export function createAir(noise: Noise): Air {
  const lamps = new LampField();
  const glow = new GlowVolume();
  const dice = diceTexture();
  return {
    lamps,
    glow,
    uniforms: airUniforms(noise, dice, lamps, glow),
    dispose() {
      lamps.dispose();
      glow.dispose();
      dice.dispose();
    },
  };
}

export const AIR_GLSL = /* glsl */ `
uniform float uTime;
uniform float uUnit;
uniform sampler2D uNoise;
uniform sampler2D uDice;
uniform vec4 uBeamAt[${BEAMS}];
uniform vec3 uBeamTo[${BEAMS}];
uniform vec3 uBeamColor[${BEAMS}];
${GLOW_GLSL}
${LAMPS_GLSL}
/** Four random values for a cell, another four for each salt. */
vec4 dice(ivec2 c, int salt) {
  return texelFetch(uDice, (c + ivec2(salt * 13, salt * 29)) & ${DICE - 1}, 0);
}
/** What the clouds send back of the city's light, on a surface. */
vec3 skyOn(vec3 n) {
  return vec3(0.15, 0.13, 0.25) * (0.55 + 0.45 * n.y);
}
/** The searchlights' light on a surface at a place. */
vec3 beamsOn(vec3 p, vec3 n) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${BEAMS}; i++) {
    vec3 d = p - uBeamAt[i].xyz;
    float along = dot(d, uBeamTo[i]);
    if (along <= 0.0) continue;
    float off = length(d - uBeamTo[i] * along) / (along * uBeamAt[i].w + 0.1);
    sum += uBeamColor[i] * smoothstep(1.0, 0.35, off) * max(0.0, 0.15 - dot(n, normalize(d)));
  }
  return sum;
}
`;
