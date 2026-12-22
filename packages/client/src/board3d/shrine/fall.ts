/**
 * What falls on the shrine (PLAN-X X3, PLAN-Z): cherry petals in spring, maple leaves in autumn, snow in winter,
 * drifting with the wind, swaying and turning, gone at the deck or the water and falling again from above. Each one's
 * place is a function of the time, worked out in its shader with the light it gets on the way: the moon's, and the
 * lanterns' as it passes them. Few over the battlefields: the cards stay readable. One draw call; none in Low (a still
 * diorama).
 */
import {
  CanvasTexture,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  type Vector3,
  Vector4,
} from "three";
import { eachLamp } from "../common/lamps";
import { hash } from "../common/noise";
import { OUT } from "./fire";
import { NIGHT_GLSL, type Night } from "./night";
import type { ShrinePlan } from "./plan";
import type { SeasonLook } from "./season";
import { mapleLeaf } from "./trees";

type Falling = NonNullable<SeasonLook["falling"]>;

/** Share of the falling things that come down over the battlefields. */
export const OVER_TABLE = 0.12;
/** They start this high over the deck. */
const HIGH = 4.4;

const KINDS: Record<Falling["kind"], { size: number; speed: number; drift: number; turn: number }> = {
  snow: { size: 0.052, speed: 0.24, drift: 1.1, turn: 0.4 },
  petal: { size: 0.085, speed: 0.26, drift: 1.6, turn: 1.7 },
  leaf: { size: 0.15, speed: 0.32, drift: 1.5, turn: 1.5 },
};

function sprite(kind: Falling["kind"]): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = "#ffffff";
  g.beginPath();
  if (kind === "leaf") {
    // A momiji leaf, its stem down; its veins a little darker than the tint.
    mapleLeaf(g, 32, 38, 30, -Math.PI / 2, "rgba(150, 130, 120, 0.7)");
  } else if (kind === "snow") {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 31);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.4, "rgba(255,255,255,0.75)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  } else {
    // A sakura petal: an oval notched at its tip.
    g.moveTo(32, 60);
    g.bezierCurveTo(4, 44, 10, 8, 26, 6);
    g.lineTo(32, 14);
    g.lineTo(38, 6);
    g.bezierCurveTo(54, 8, 60, 44, 32, 60);
    g.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Where each one starts (x, z), before the wind takes it: `OVER_TABLE` of them at most over the battlefields. */
export function births(plan: ShrinePlan, count: number, drift: number): [number, number][] {
  const { stage, rim } = plan;
  const area = { x0: stage.x0 - 6, x1: stage.x1 + 5, z0: stage.z0 - 4.5, z1: stage.z1 + 1 };
  return Array.from({ length: count }, (_, i): [number, number] => {
    for (let k = 0; ; k++) {
      const x = area.x0 + hash(i, k, 1, 61) * (area.x1 - area.x0);
      const z = area.z0 + hash(i, k, 2, 61) * (area.z1 - area.z0);
      const over = x + drift > rim.x0 && x < rim.x1 && z > rim.z0 && z < rim.z1;
      if (!over || i < count * OVER_TABLE || k > 40) return [x, z];
    }
  });
}

export interface Fall {
  mesh: Mesh;
  dispose(): void;
}

export function createFall(o: {
  plan: ShrinePlan;
  look: Falling;
  count: number;
  night: Night;
  /** The moonlight and the sky's light now. */
  moon: Vector3;
  sky: Vector3;
}): Fall {
  const { plan, look, count, night } = o;
  const kind = KINDS[look.kind];
  const texture = sprite(look.kind);
  const quad = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.getAttribute("position"));
  geometry.setAttribute("uv", quad.getAttribute("uv"));
  const born = new Float32Array(count * 4);
  const tint = new Float32Array(count * 3);
  const c = new Color();
  births(plan, count, kind.drift).forEach(([x, z], i) => {
    born.set([x, z, hash(i, 3, 0, 61), hash(i, 4, 0, 61)], i * 4);
    c.set(look.colors[i % look.colors.length] as string);
    tint.set([c.r, c.g, c.b], i * 3);
  });
  geometry.setAttribute("aBorn", new InstancedBufferAttribute(born, 4));
  geometry.setAttribute("aTint", new InstancedBufferAttribute(tint, 3));
  geometry.instanceCount = count;
  const { stage } = plan;
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
attribute vec4 aBorn;
attribute vec3 aTint;
uniform vec4 uStage;
uniform float uDeck;
uniform vec4 uKind;
uniform vec3 uMoonLight;
uniform vec3 uSkyLight;
varying vec2 vUv;
varying vec4 vLit;
${NIGHT_GLSL}
void main() {
  vUv = uv;
  float speed = uKind.y * (0.7 + 0.6 * aBorn.w);
  float age = fract(uTime * speed / ${HIGH.toFixed(1)} + aBorn.z);
  float t = uTime + aBorn.z * 97.0;
  vec3 p = vec3(aBorn.x + uKind.z * age, 0.0, aBorn.y);
  p.x += 0.13 * sin(t * 1.1 + aBorn.w * 31.0) + 0.05 * sin(t * 2.7);
  p.z += 0.1 * cos(t * 0.9 + aBorn.w * 17.0);
  bool inside = p.x > uStage.x && p.x < uStage.z && p.z > uStage.y && p.z < uStage.w;
  float ground = inside ? uDeck + 0.02 : uWaterY;
  p.y = mix(uDeck + ${HIGH.toFixed(1)}, ground, age);
  // Turning about an axis of its own.
  vec3 axis = normalize(vec3(sin(aBorn.w * 50.0), 0.4, cos(aBorn.z * 50.0)));
  float a = t * uKind.w * (0.6 + 0.8 * aBorn.w);
  vec3 v = vec3(position.x, position.y, 0.0) * uKind.x * (0.65 + 0.7 * aBorn.w);
  v = v * cos(a) + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - cos(a));
  // The snow's flakes face the viewer: they have no thin side.
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  #ifdef FLAKE
  view.xy += position.xy * uKind.x * (0.55 + 0.9 * aBorn.w) * length(modelMatrix[0].xyz);
  #else
  view.xyz += mat3(modelViewMatrix) * v;
  #endif
  vec3 light = uSkyLight + uMoonLight * moonPass(p, 3.0) * 0.4;
  ${eachLamp(
    "solid",
    "p.xz",
    `vec3 d = uLampAt[i].xyz - p;
    light += uLampColor[i].rgb * lampFall(dot(d, d), uLampAt[i].w) * 0.32;`,
  )}
  vLit = vec4(aTint * light, smoothstep(0.0, 0.06, age) * smoothstep(1.0, 0.97, age));
  gl_Position = projectionMatrix * view;
}`,
    fragmentShader: /* glsl */ `
varying vec2 vUv;
varying vec4 vLit;
uniform sampler2D map;
void main() {
  vec4 c = texture2D(map, vUv);
  gl_FragColor = vec4(c.rgb * vLit.rgb, c.a * vLit.a);
  ${OUT}
}`,
    uniforms: {
      ...night.uniforms,
      map: { value: texture },
      uStage: { value: new Vector4(stage.x0, stage.z0, stage.x1, stage.z1) },
      uDeck: { value: plan.deck },
      uKind: { value: new Vector4(kind.size, kind.speed, kind.drift, kind.turn) },
      uMoonLight: { value: o.moon },
      uSkyLight: { value: o.sky },
    },
    defines: look.kind === "snow" ? { FLAKE: "" } : {},
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return {
    mesh,
    dispose() {
      for (const x of [texture, material, geometry, quad]) x.dispose();
    },
  };
}
