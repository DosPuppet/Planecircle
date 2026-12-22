/**
 * The mist and the glows of the lowest quality (PLAN-X X1, PLAN-Z), which has no post-processing (`haze.ts`): two still
 * sheets of moonlit fog over the bay, never over the stage, and a halo around each lamp. A few draw calls.
 */
import {
  AdditiveBlending,
  type BufferGeometry,
  Group,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type Vector3,
  Vector4,
} from "three";
import { eachLamp, MAX_LAMPS } from "../common/lamps";
import { OUT } from "./fire";
import { NIGHT_GLSL, type Night } from "./night";
import type { ShrinePlan } from "./plan";

export interface Mist {
  group: Group;
  dispose(): void;
}

export function createMist(o: { plan: ShrinePlan; night: Night; moon: Vector3; sky: Vector3 }): Mist {
  const { plan, night } = o;
  const { stage } = plan;
  const group = new Group();
  const sheet = new PlaneGeometry(stage.x1 - stage.x0 + 24, stage.z1 - stage.z0 + 22);
  sheet.rotateX(-Math.PI / 2);
  const sheets = [
    { lift: 0.28, strength: 0.6, seed: 0.1 },
    { lift: 0.8, strength: 0.4, seed: 0.57 },
  ].map(({ lift, strength, seed }) => {
    const m = new ShaderMaterial({
      vertexShader: /* glsl */ `
uniform float uUnit;
varying vec3 vPlace;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPlace = world.xyz * uUnit;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
      fragmentShader: /* glsl */ `
varying vec3 vPlace;
uniform vec4 uStage;
uniform float uStrength;
uniform float uSeed;
uniform vec3 uMoonLight;
uniform vec3 uSkyLight;
${NIGHT_GLSL}
void main() {
  vec2 p = vPlace.xz;
  float n = texture2D(uNoise, p * 0.028 + uSeed + uTime * 0.0012).r * 0.65 + texture2D(uNoise, p * 0.071 - uSeed).g * 0.35;
  vec2 o = max(uStage.xy - p, p - uStage.zw);
  float a = smoothstep(0.4, 0.7, n) * smoothstep(-0.2, 1.6, max(o.x, o.y)) * uStrength;
  vec3 light = uSkyLight * 0.3 + uMoonLight * 0.1 * cloudPass(p);
  ${eachLamp(
    "solid",
    "p",
    `vec3 d = uLampAt[i].xyz - vPlace;
    light += uLampColor[i].rgb * lampFall(dot(d, d), uLampAt[i].w) * 0.06;`,
  )}
  gl_FragColor = vec4(light, a);
  ${OUT}
}`,
      uniforms: {
        ...night.uniforms,
        uStage: { value: new Vector4(stage.x0, stage.z0, stage.x1, stage.z1) },
        uStrength: { value: strength },
        uSeed: { value: seed },
        uMoonLight: { value: o.moon },
        uSkyLight: { value: o.sky },
      },
      transparent: true,
      depthWrite: false,
    });
    const mesh = new Mesh(sheet, m);
    mesh.position.set((stage.x0 + stage.x1) / 2, plan.level + lift, (stage.z0 + stage.z1) / 2);
    mesh.renderOrder = 2;
    group.add(mesh);
    return m;
  });

  // The halos: a card for each lamp, its place and its color read where the materials read them.
  const quad = new PlaneGeometry(1, 1);
  const cards = new InstancedBufferGeometry();
  cards.index = quad.index;
  cards.setAttribute("position", quad.getAttribute("position"));
  cards.instanceCount = MAX_LAMPS;
  const halo = new ShaderMaterial({
    vertexShader: /* glsl */ `
varying vec2 vAt;
varying vec3 vGlow;
${NIGHT_GLSL}
void main() {
  vAt = position.xy * 2.0;
  vec4 lamp = uLampAt[gl_InstanceID];
  vec4 color = uLampColor[gl_InstanceID];
  float wide = gl_InstanceID < uLampCount ? 1.15 * color.a : 0.0;
  vGlow = color.rgb;
  vec4 view = viewMatrix * vec4(lamp.xyz / uUnit, 1.0);
  view.xy += position.xy * wide / uUnit;
  gl_Position = projectionMatrix * view;
}`,
    fragmentShader: /* glsl */ `
varying vec2 vAt;
varying vec3 vGlow;
void main() {
  float d = max(0.0, 1.0 - length(vAt));
  gl_FragColor = vec4(vGlow * d * d * d * 0.8, 1.0);
  ${OUT}
}`,
    uniforms: night.uniforms,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const halos = new Mesh(cards as BufferGeometry, halo);
  halos.frustumCulled = false;
  halos.renderOrder = 4;
  group.add(halos);
  return {
    group,
    dispose() {
      for (const x of [sheet, quad, cards, halo, ...sheets]) x.dispose();
    },
  };
}
