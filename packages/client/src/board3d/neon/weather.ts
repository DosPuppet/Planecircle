/**
 * The city's weather (PLAN-AA): the rain, driven by a wind that gusts, each drop lit by what it falls past (a sign, a
 * headlight, the dragon); its splashes on our roof; the steam that rises from the vents. All of it moves in the vertex
 * shaders. Few drops fall over the battlefields: the cards must stay clear.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type Object3D,
  ShaderMaterial,
} from "three";
import type { Bounds } from "../arena";
import { eachLamp } from "../common/lamps";
import { hash } from "../common/noise";
import { AIR_GLSL, type Air } from "./air";
import type { Vent } from "./districts";
import type { NeonPlan } from "./plan";

/** From where the rain is seen, down to where the smog takes it. */
const SKY = 8;
const LOST = -13;

export interface Drop {
  x: number;
  z: number;
  /** Where it ends: the roof, or the depths. */
  y: number;
}

const inside = (b: Bounds, x: number, z: number) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;

/** The rain's drops: most of them around the roof, one in seven of those that would fall on the table. */
export function drops(plan: NeonPlan, n: number): Drop[] {
  const { roof, rim, deck } = plan;
  const out: Drop[] = [];
  for (let i = 0; out.length < n && i < n * 6; i++) {
    const x = roof.x0 - 8 + (roof.x1 - roof.x0 + 16) * hash(i, 1, 21);
    const z = roof.z0 - 5 + (roof.z1 - roof.z0 + 9) * hash(i, 2, 21);
    if (inside(rim, x, z) && hash(i, 3, 21) > 0.14) continue;
    out.push({ x, z, y: inside(roof, x, z) ? deck : LOST });
  }
  return out;
}

const LIT = /* glsl */ `
${AIR_GLSL}
/** What a drop, a splash or a puff takes of the light around it. */
vec3 litAt(vec3 p) {
  vec3 sum = glowAt(p);
  ${eachLamp(
    "solid",
    "p.xz",
    `vec3 d = uLampAt[i].xyz - p;
    float d2 = dot(d, d);
    float reach = uLampAt[i].w;
    if (d2 > reach * reach) continue;
    sum += uLampColor[i].rgb * lampFall(d2 + 0.12, reach);`,
  )}
  return sum;
}
`;

const quads = (corners: number[], n: number): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(corners), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = n;
  return g;
};

export interface Weather {
  objects: Object3D[];
  dispose(): void;
}

export function createWeather(o: {
  plan: NeonPlan;
  air: Air;
  vents: Vent[];
  rain: number;
  splashes: number;
  puffs: number;
}): Weather {
  const { plan, air, vents } = o;
  const owned: { dispose(): void }[] = [];
  const objects: Object3D[] = [];
  const add = (g: InstancedBufferGeometry, m: ShaderMaterial, order: number) => {
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    owned.push(g, m);
    objects.push(mesh);
  };
  const uniforms = { ...air.uniforms, uDeck: { value: plan.deck } };
  const additive = { transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide } as const;

  if (o.rain > 0) {
    const list = drops(plan, o.rain);
    const g = quads([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], list.length);
    const from = new Float32Array(list.length * 4);
    const how = new Float32Array(list.length * 2);
    list.forEach((d, i) => {
      from.set([d.x, d.y, d.z, hash(i, 4, 21)], i * 4);
      how.set([9 + 5 * hash(i, 5, 21), hash(i, 6, 21)], i * 2);
    });
    g.setAttribute("aDrop", new InstancedBufferAttribute(from, 4));
    g.setAttribute("aHow", new InstancedBufferAttribute(how, 2));
    add(
      g,
      new ShaderMaterial({
        ...additive,
        vertexShader: /* glsl */ `
${LIT}
attribute vec4 aDrop;
attribute vec2 aHow;
varying vec3 vLight;
varying float vAlong;
void main() {
  float tall = ${SKY.toFixed(1)} - aDrop.y;
  float fall = fract(aDrop.w + uTime * aHow.x / tall);
  float h = tall * (1.0 - fall);
  // The wind: it leans the rain more or less, in gusts that cross the roof.
  float gust = texture2D(uNoise, vec2(aDrop.x * 0.012 - uTime * 0.05, aDrop.z * 0.012 + 0.3)).r;
  vec3 lean = normalize(vec3(0.05 + 0.5 * smoothstep(0.35, 0.75, gust), -1.0, 0.1));
  vec3 p = vec3(aDrop.x, aDrop.y, aDrop.z) - lean * h / -lean.y * 1.0;
  float long_ = 0.32 + 0.38 * aHow.y;
  vec3 q = p - lean * position.y * long_;
  vec4 a = projectionMatrix * viewMatrix * vec4(p / uUnit, 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(q / uUnit, 1.0);
  vec2 way = b.xy / b.w - a.xy / a.w;
  vec2 across = normalize(vec2(-way.y, way.x) + 1e-6);
  vec4 at = mix(a, b, position.y);
  at.xy += across * position.x * 0.0085 * projectionMatrix[1][1] / uUnit * vec2(projectionMatrix[0][0] / projectionMatrix[1][1], 1.0);
  gl_Position = at;
  vAlong = position.y;
  vLight = (litAt(p) * 0.22 + vec3(0.06, 0.072, 0.1)) * (0.4 + 0.6 * aHow.y) * smoothstep(0.0, 0.06, fall);
}`,
        fragmentShader: /* glsl */ `
varying vec3 vLight;
varying float vAlong;
void main() {
  gl_FragColor = vec4(vLight * max(0.0, 1.0 - vAlong), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
        uniforms,
      }),
      12,
    );
  }

  if (o.splashes > 0) {
    // On the bare deck, never on the panels: a crown of drops that jumps and falls.
    const { roof, mats, piles } = plan;
    const at: number[] = [];
    for (let i = 0; at.length < o.splashes * 3 && i < o.splashes * 8; i++) {
      const x = roof.x0 + (roof.x1 - roof.x0) * hash(i, 1, 23);
      const z = roof.z0 + (roof.z1 - roof.z0) * hash(i, 2, 23);
      if ([...mats, ...piles].some((b) => inside(b, x, z))) continue;
      at.push(x, z, hash(i, 3, 23));
    }
    const g = quads([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], at.length / 3);
    g.setAttribute("aSplash", new InstancedBufferAttribute(new Float32Array(at), 3));
    add(
      g,
      new ShaderMaterial({
        ...additive,
        vertexShader: /* glsl */ `
${LIT}
uniform float uDeck;
attribute vec3 aSplash;
varying vec3 vLight;
varying vec3 vCrown;
void main() {
  float t = uTime * 1.7 + aSplash.z;
  float life = fract(t) * 1.6;
  vec4 r = dice(ivec2(int(floor(t)) * 3, int(aSplash.z * 64.0)), 3);
  vec3 p = vec3(aSplash.x + (r.x - 0.5) * 0.5, uDeck, aSplash.y + (r.y - 0.5) * 0.5);
  float size = life < 1.0 ? 0.045 + 0.06 * r.z : 0.0;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  p += right * position.x * size * (0.5 + life) + vec3(0.0, position.y * size * 1.7, 0.0);
  vCrown = vec3(position.xy, life);
  vLight = litAt(p) * 0.3 + vec3(0.05, 0.06, 0.085);
  gl_Position = projectionMatrix * viewMatrix * vec4(p / uUnit, 1.0);
}`,
        fragmentShader: /* glsl */ `
varying vec3 vLight;
varying vec3 vCrown;
void main() {
  // Five threads of water, thrown out and falling back.
  float x = vCrown.x * 2.5;
  float n = floor(x + 0.5);
  float rise = vCrown.z * (1.0 - vCrown.z) * 4.0 * (1.0 - 0.12 * n * n);
  float drop = smoothstep(0.34, 0.0, abs(x - n)) * smoothstep(0.3, 0.0, abs(vCrown.y - rise * 0.8));
  gl_FragColor = vec4(vLight * drop * (1.0 - vCrown.z), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
        uniforms,
      }),
      11,
    );
  }

  if (o.puffs > 0 && vents.length) {
    const g = quads([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], vents.length * o.puffs);
    const from = new Float32Array(vents.length * o.puffs * 4);
    const how = new Float32Array(vents.length * o.puffs * 2);
    vents.forEach(([x, y, z, strength], v) => {
      for (let k = 0; k < o.puffs; k++) {
        from.set([x, y, z, (k + hash(v, k, 25) * 0.6) / o.puffs], (v * o.puffs + k) * 4);
        how.set([strength, hash(v, k, 26)], (v * o.puffs + k) * 2);
      }
    });
    g.setAttribute("aPuff", new InstancedBufferAttribute(from, 4));
    g.setAttribute("aHow", new InstancedBufferAttribute(how, 2));
    add(
      g,
      new ShaderMaterial({
        ...additive,
        vertexShader: /* glsl */ `
${LIT}
attribute vec4 aPuff;
attribute vec2 aHow;
varying vec2 vAt;
varying vec4 vLight;
void main() {
  float t = uTime * 0.21 + aPuff.w;
  float life = fract(t);
  float gust = texture2D(uNoise, vec2(aPuff.x * 0.012 - uTime * 0.05, aPuff.z * 0.012 + 0.3)).r;
  vec3 p = aPuff.xyz + vec3((0.15 + 1.5 * smoothstep(0.35, 0.75, gust)) * life * life, life * 1.5, 0.25 * life * life);
  float size = (0.1 + 0.62 * life) * aHow.x;
  float turn = aHow.y * 6.28 + uTime * 0.2;
  vec2 c = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vAt = position.xy;
  vLight = vec4(litAt(p) * 0.2 + vec3(0.02, 0.024, 0.03), aHow.y);
  vLight.rgb *= smoothstep(0.0, 0.12, life) * (1.0 - life) * (1.0 - life);
  gl_Position = projectionMatrix * viewMatrix * vec4((p + (right * c.x + up * c.y) * size) / uUnit, 1.0);
}`,
        fragmentShader: /* glsl */ `
uniform sampler2D uNoise;
varying vec2 vAt;
varying vec4 vLight;
void main() {
  float d = 1.0 - dot(vAt, vAt);
  if (d <= 0.0) discard;
  float n = texture2D(uNoise, vAt * 0.16 + vLight.a * vec2(3.1, 7.7)).g;
  gl_FragColor = vec4(vLight.rgb * d * smoothstep(0.3, 0.75, n + 0.25 * d), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
        uniforms,
      }),
      10,
    );
  }
  return {
    objects,
    dispose() {
      for (const x of owned) x.dispose();
    },
  };
}
