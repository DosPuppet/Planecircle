/**
 * The tavern's air (PLAN-AB), marched through at half resolution by the image chain the dioramas share
 * (`common/imaging.ts`): the smoke of the hearth and of the pipes, in veils that drift under the beams. It takes the
 * hearth's light where nothing hides it (its baked shadows cut dark shafts in it), the moon's through the panes of the
 * high windows, and each candle's (its halo solved exactly along the sight: no steps to see). It thins out over the
 * battlefields.
 */
import { type PerspectiveCamera, type Scene, type Texture, Vector3, type WebGLRenderer } from "three";
import { ImageWithAir, ORDER } from "../common/imaging";
import { eachLamp, HALO } from "../common/lamps";
import type { BoardPost } from "../post";
import type { Quality } from "../quality";
import { FLOOR } from "./plan";
import { ROOM_GLSL, type Room } from "./room";

const SMOKE = /* glsl */ `
varying vec2 vUv;
${ORDER}
uniform sampler2D tDepth;
uniform sampler3D uVolume;
uniform mat4 uUnproject;
uniform vec3 uEye;
uniform vec3 uMoonLight;
uniform float uHalo;
uniform float uThick;
${ROOM_GLSL}
/** The smoke lies under the beams. */
const float CEILING = 3.1;

float smokeAt(vec3 p) {
  vec3 q = p * vec3(0.052, 0.1, 0.052) + uTime * vec3(0.0042, -0.0035, 0.0026);
  float a = texture(uVolume, q).r;
  float b = texture(uVolume, q * 2.9 + vec3(a * 0.5) - uTime * vec3(0.003, 0.009, -0.004)).r;
  float veil = smoothstep(0.46, 0.74, a * 0.6 + b * 0.4);
  float h = smoothstep(${(FLOOR - 0.1).toFixed(2)}, 1.3, p.y) * smoothstep(CEILING, 1.7, p.y);
  // Clear over the table: the cards are read through it.
  vec2 o = max(uTable.xy - p.xz, p.xz - uTable.zw);
  float over = smoothstep(1.2, -1.4, max(o.x, o.y));
  return uThick * (0.16 + 1.9 * veil * h) * mix(1.0, 0.42, over);
}

void main() {
  vec4 c = uUnproject * vec4(vUv * 2.0 - 1.0, texture2D(tDepth, vUv).r * 2.0 - 1.0, 1.0);
  vec3 ray = c.xyz / c.w - uEye;
  float far = length(ray);
  ray /= far;
  float down = min(ray.y, -1e-3);
  float near = clamp((CEILING - uEye.y) / down, 0.0, far);
  float ds = (far - near) / float(STEPS);
  float t = near + ds * orderHere();
  // Smoke sends the light on ahead rather than back.
  float toMoon = dot(ray, uMoonDir);
  float moonward = 0.5 + 0.75 / pow(1.36 - 1.2 * toMoon, 1.5);
  // (The clouds are wide: once for the whole sight.)
  vec3 moonlit = uMoonLight * moonward * cloudsAt(moonFoot(uEye + ray * (near + far) * 0.5));
  vec3 light = vec3(0.0);
  float clear = 1.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = uEye + ray * t;
    float took = 1.0 - exp(-smokeAt(p) * ds);
    vec4 from = fireFrom(p);
    vec2 foot = (fireFoot(p, uLevels.x) - uTableAt.xy) * uTableAt.zw;
    vec3 seen = any(greaterThan(abs(foot - 0.5), vec2(0.5))) ? vec3(1.0) : textureLod(uTableSeen, foot, 1.0).rgb;
    float fireward = 0.45 + 0.6 / pow(1.36 - 1.2 * dot(ray, from.xyz), 1.5);
    // (Its strength close to the flames is kept down: the smoke there would hide the hearth.)
    vec3 lit = uFireColor * (from.w / (1.0 + 1.6 * from.w)) * dot(seen, uFireNow) * fireward * 0.115;
    lit += moonlit * panesAt(moonFoot(p), 2.2);
    lit += vec3(0.030, 0.019, 0.012);
    light += clear * took * lit;
    clear *= 1.0 - took;
    t += ds;
  }
  vec3 halo = vec3(0.0);
  vec2 foot = uEye.xz + ray.xz * ((uLevels.y - uEye.y) / down);
  ${eachLamp(
    "air",
    "foot",
    // (A lamp without a glow is in no list of the air's: nothing to divide by.)
    `vec3 l = uLampAt[i].xyz - uEye;
    float along = dot(l, ray);
    float d2 = dot(l, l) - along * along;
    float wide = ${HALO.toFixed(2)} * uLampColor[i].a;
    if (d2 > wide * wide) continue;
    float d = sqrt(max(d2, 0.0) + 0.02);
    float edge = 1.0 - d2 / (wide * wide);
    halo += uLampColor[i].rgb * edge * edge * (atan((far - along) / d) - atan(-along / d)) / d;`,
  )}
  gl_FragColor = vec4(light + halo * uHalo, clear);
}`;

/** The tavern's image: its smoke, and the picture's look. */
export function tavernImage(
  renderer: WebGLRenderer,
  world: Scene,
  camera: PerspectiveCamera,
  room: Room,
  volume: Texture,
  moon: { value: Vector3 },
  quality: Quality,
  samples: number,
): BoardPost {
  const high = quality === "high";
  return new ImageWithAir({
    renderer,
    world,
    camera,
    unit: room.uniforms.uUnit,
    samples,
    air: {
      fragment: SMOKE,
      uniforms: {
        ...room.uniforms,
        uVolume: { value: volume },
        uMoonLight: moon,
        uHalo: { value: 0.03 },
        uThick: { value: 0.043 },
      },
      defines: { STEPS: high ? 16 : 8 },
    },
    shade: high ? { reach: 0.5, taps: 12, strength: "9.0", floor: () => FLOOR - 0.05 } : null,
    bloom: { threshold: 0.95, strength: 0.3, spread: 0.6 },
    // The shadows towards the night's blue, the lights towards the fire's gold.
    grade: { shadows: new Vector3(0.95, 0.98, 1.07), lights: new Vector3(1.04, 1.0, 0.95), saturation: 1.06, vignette: 0.42 },
  });
}
