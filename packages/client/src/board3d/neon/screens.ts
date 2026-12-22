/**
 * The city's great screens and its shops' boards (PLAN-AA), one mesh for all.
 *
 * A screen is a wall of light diodes in a dark frame. It shows its ads in turn (`ads.ts`), the picture drifting slowly, a
 * line of light running down it, and tears itself to the next one (slices pulled sideways, colors apart). Its light is a
 * lamp of the color of what it shows: it changes with the ad and falters with the glitch, on the walls, the roofs, the
 * smog; the one over the far right corner is the light that falls on the table. A board is a box of backlit plastic: it
 * shows one word, its tubes buzz.
 */
import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, Vector3 } from "three";
import type { Joinery } from "../common/kit";
import { ADS, type AdAtlas, adAt, boardAt } from "./ads";
import type { Air } from "./air";
import type { Screen } from "./plan";
import { HAZE_GLSL } from "./smog";
import { PAINTS } from "./works";

/** Seconds an ad stays; how long the change takes. */
export const AD_SECONDS = 7;
const TEAR = 0.55;

/** What a screen shows at a time: its ad, how torn the picture is (0 to 1). The shader's clock is the same. */
export function showing(seed: number, time: number): { ad: number; torn: number } {
  const t = time / AD_SECONDS + seed * 0.37;
  const slide = Math.floor(t);
  const into = (t - slide) * AD_SECONDS;
  return { ad: (slide * 3 + seed) % ADS, torn: Math.max(0, 1 - into / TEAR, 1 - (AD_SECONDS - into) / 0.18) };
}

/** A shop's board: its middle, its size, where it faces, which one of the atlas. */
export interface Board {
  at: [number, number, number];
  w: number;
  h: number;
  turn: number;
  k: number;
}

export interface Screens {
  mesh: Mesh;
  /** The color a screen sheds now (its number in the plan). */
  shed(i: number): Color;
  update(time: number): void;
  dispose(): void;
}

const CORNERS = [
  [-0.5, 0.5],
  [0.5, 0.5],
  [0.5, -0.5],
  [-0.5, -0.5],
] as const;

export function createScreens(o: {
  displays: Screen[];
  boards: Board[];
  works: Joinery;
  air: Air;
  atlas: AdAtlas;
  eye: { value: unknown };
  /** Where no smog is marched after the scene. */
  haze: boolean;
}): Screens {
  const { displays, boards, works, air, atlas } = o;
  const n = displays.length + boards.length;
  const position = new Float32Array(n * 12);
  const uv = new Float32Array(n * 8);
  const size = new Float32Array(n * 16);
  const index: number[] = [];
  const side = new Vector3();
  const front = new Vector3();
  const quad = (i: number, d: Pick<Screen, "at" | "w" | "h" | "turn">, seed: number, kind: number) => {
    const [x, y, z] = d.at;
    side.set(Math.cos(d.turn), 0, -Math.sin(d.turn));
    front.set(Math.sin(d.turn), 0, Math.cos(d.turn));
    CORNERS.forEach(([a, b], k) => {
      position.set([x + side.x * a * d.w, y + b * d.h, z + side.z * a * d.w], (i * 4 + k) * 3);
      uv.set([a + 0.5, 0.5 - b], (i * 4 + k) * 2);
      size.set([d.w, d.h, seed, kind], (i * 4 + k) * 4);
    });
    index.push(i * 4, i * 4 + 3, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 1);
  };
  const lamps = displays.map((d, i) => {
    const [x, y, z] = d.at;
    quad(i, d, d.seed, d.h > d.w ? 1 : 0);
    // Its frame, the arms that hold it off the wall.
    const turn: [number, number, number] = [0, d.turn, 0];
    const at = (a: number, b: number, c: number): [number, number, number] => [
      x + side.x * a + front.x * c,
      y + b,
      z + side.z * a + front.z * c,
    ];
    works.box(PAINTS.black, [d.w + 0.24, d.h + 0.24, 0.1], at(0, 0, -0.06), turn);
    for (const s of [-1, 1]) {
      works.box(PAINTS.steel, [d.w + 0.3, 0.07, 0.16], at(0, (s * (d.h + 0.2)) / 2, -0.02), turn);
      works.box(PAINTS.steel, [0.07, d.h + 0.3, 0.16], at((s * (d.w + 0.2)) / 2, 0, -0.02), turn);
    }
    const area = d.w * d.h;
    return air.lamps.add({
      at: { x: x + front.x * 1.5, y, z: z + front.z * 1.5 },
      color: "#ffffff",
      power: 0.5 * area,
      reach: 5 + Math.sqrt(area) * 1.5,
      glow: Math.min(2, 0.5 + Math.sqrt(area) * 0.3),
    });
  });
  boards.forEach((b, i) => {
    quad(displays.length + i, b, b.k, 2);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setAttribute("aScreen", new BufferAttribute(size, 4));
  geometry.setIndex(index);
  const wide = adAt(0, false);
  const tall = adAt(0, true);
  const shop = boardAt(0);
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
attribute vec4 aScreen;
uniform float uUnit;
varying vec2 vUv;
varying vec3 vPlace;
flat varying vec4 vScreen;
void main() {
  vUv = uv;
  vScreen = aScreen;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPlace = world.xyz * uUnit;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uAds;
uniform sampler2D uDice;
uniform float uTime;
varying vec2 vUv;
varying vec3 vPlace;
flat varying vec4 vScreen;
#ifdef HAZE
uniform vec3 uEye;
uniform sampler3D uGlowMap;
uniform vec3 uGlowAt;
uniform vec3 uGlowBy;
vec3 glowAt(vec3 p) { return texture(uGlowMap, (p - uGlowAt) * uGlowBy).rgb; }
${HAZE_GLSL}
#endif
vec3 atlasPixel(vec2 from, vec2 size, vec2 uv, vec2 dx, vec2 dy) {
  return textureGrad(uAds, from + clamp(uv, vec2(0.012), vec2(0.988)) * size, dx * size, dy * size).rgb;
}
void main() {
  vec2 dx = dFdx(vUv);
  vec2 dy = dFdy(vUv);
  int seed = int(vScreen.z + 0.5);
  vec3 col;
  if (vScreen.w > 1.5) {
    // A board: its tubes buzz, one now and then fails.
    vec4 r = texelFetch(uDice, ivec2(int(uTime * 13.0), seed * 5 + int(vScreen.x * 90.0)) & 63, 0);
    vec4 spell = texelFetch(uDice, ivec2(int(uTime * 0.4), seed * 3 + int(vScreen.y * 70.0)) & 63, 0);
    float power = spell.x < 0.1 && r.x < 0.5 ? 0.25 : 1.0;
    col = atlasPixel(vec2(float(seed) * ${shop[2]}, ${shop[1]}), vec2(${shop[2]}, ${shop[3]}), vUv, dx, dy) * 1.5 * power;
  } else {
    bool tall = vScreen.w > 0.5;
    float t = uTime / ${AD_SECONDS.toFixed(1)} + vScreen.z * 0.37;
    float slide = floor(t);
    float into = (t - slide) * ${AD_SECONDS.toFixed(1)};
    float torn = max(0.0, max(1.0 - into / ${TEAR.toFixed(2)}, 1.0 - (${AD_SECONDS.toFixed(1)} - into) / 0.18));
    int ad = (int(slide) * 3 + seed) % ${ADS};
    vec2 size = tall ? vec2(${tall[2]}, ${tall[3]}) : vec2(${wide[2]}, ${wide[3]});
    vec2 from = tall ? vec2(float(ad) * size.x, ${tall[1]}) : vec2(float(ad % 4) * size.x, float(ad / 4) * size.y);
    // The picture drifts towards the viewer.
    vec2 uv = (vUv - 0.5) * (1.0 - 0.012 * into) + 0.5;
    // Torn: slices pulled aside, the colors apart, a few blocks out.
    int beat = int(uTime * 22.0);
    vec4 slice = texelFetch(uDice, ivec2(int(vUv.y * 14.0), beat + seed * 7) & 63, 0);
    uv.x += (slice.x - 0.5) * 0.5 * torn * step(0.35, slice.y);
    if (torn > 0.0) {
      float apart = 0.03 * torn * slice.z;
      col = vec3(
        atlasPixel(from, size, uv + vec2(apart, 0.0), dx, dy).r,
        atlasPixel(from, size, uv, dx, dy).g,
        atlasPixel(from, size, uv - vec2(apart, 0.0), dx, dy).b
      );
      vec4 block = texelFetch(uDice, ivec2(vUv * vScreen.xy * 2.5) + ivec2(beat, seed) & 63, 0);
      col *= 1.0 - step(block.x, torn * 0.6) * 0.8;
    } else col = atlasPixel(from, size, uv, dx, dy);
    // The diodes, where they can be told apart; a line of light running down.
    vec2 grid = vUv * vScreen.xy * 26.0;
    vec2 f = abs(fract(grid) - 0.5);
    float near = smoothstep(0.6, 0.2, max(fwidth(grid.x), fwidth(grid.y)));
    col *= mix(1.0, 1.45 * smoothstep(0.5, 0.3, max(f.x, f.y)), near * 0.8);
    float line = fract(vUv.y - uTime * 0.13 + vScreen.z * 0.3);
    col *= 1.0 + 0.35 * smoothstep(0.93, 1.0, line);
    col = col * 1.9 + vec3(0.006, 0.008, 0.014);
  }
  #ifdef HAZE
  col = hazed(col, vPlace, uEye);
  #endif
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    uniforms: {
      ...air.glow.uniforms,
      uAds: { value: atlas.texture },
      uDice: air.uniforms.uDice,
      uTime: air.uniforms.uTime,
      uUnit: air.uniforms.uUnit,
      uEye: o.eye,
    },
    defines: o.haze ? { HAZE: "" } : {},
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 1;
  const now = displays.map(() => new Color());
  return {
    mesh,
    shed: (i) => now[i] as Color,
    update(time) {
      displays.forEach((d, i) => {
        const { ad, torn } = showing(d.seed, time);
        // It falters while it tears, as the picture does.
        const power = 1 - torn * (0.45 + 0.4 * Math.sin(time * 71 + d.seed));
        (now[i] as Color).copy(atlas.colors[ad] as Color).multiplyScalar(power);
        air.lamps.tint(lamps[i] as number, now[i] as Color, 0.5 * d.w * d.h);
      });
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
