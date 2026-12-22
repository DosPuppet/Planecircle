/**
 * The holograms (PLAN-AA): a dragon of light, ten units long, that swims around its tower, dives into the canyon along our
 * roof and climbs back (high over the city, only the wet deck shows it); three carp over the rooftop bar's pool. Each is a
 * body modelled straight, bent along its way in the vertex shader (`paths.ts`), its flanks waving. Light added to what is
 * behind it: brighter where its skin turns away, its scales drawn, scanned by lines that climb. Lamps swim with it: it
 * colors the walls and the smog it passes.
 */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import { merged, placed, tube } from "../common/kit";
import type { Air } from "./air";
import { PATHS_GLSL, Paths, type Way } from "./paths";
import type { NeonPlan } from "./plan";

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Parts of a body, each with how bright it shines; z runs from the snout (0) back. */
class Body {
  private parts: BufferGeometry[] = [];

  add(g: BufferGeometry, bright = 1, scaled = 0): this {
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    const n = flat.getAttribute("position").count;
    const look = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) look.set([bright, scaled], i * 2);
    flat.setAttribute("aLook", new BufferAttribute(look, 2));
    this.parts.push(flat);
    return this;
  }

  /** A flat fin through its points (x, y, z each), a fan from the first. */
  fin(points: number[], bright = 1): this {
    const p: number[] = [];
    for (let i = 3; i + 5 < points.length; i += 3) p.push(...points.slice(0, 3), ...points.slice(i, i + 6));
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
    g.computeVertexNormals();
    return this.add(g, bright);
  }

  /** For one of the swimmers: its way, its place on it, its speed, its colors. */
  build(
    way: number,
    from: number,
    rate: number,
    length: number,
    wave: [number, number, number],
    colors: [string, string],
  ): BufferGeometry {
    const g = merged(this.parts);
    const n = g.getAttribute("position").count;
    const swim = new Float32Array(n * 4);
    const sway = new Float32Array(n * 3);
    const [a, b] = colors.map((c) => new Color(c)) as [Color, Color];
    const first = new Float32Array(n * 3);
    const last = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      swim.set([way, from, rate, 1 / length], i * 4);
      sway.set(wave, i * 3);
      first.set([a.r, a.g, a.b], i * 3);
      last.set([b.r, b.g, b.b], i * 3);
    }
    g.setAttribute("aSwim", new BufferAttribute(swim, 4));
    g.setAttribute("aSway", new BufferAttribute(sway, 3));
    g.setAttribute("aHead", new BufferAttribute(first, 3));
    g.setAttribute("aTail", new BufferAttribute(last, 3));
    return g;
  }
}

/** The dragon's length, and how thick it is along it. */
const LONG = 10.5;
const thick = (z: number) => {
  const s = (z - 0.7) / (LONG - 0.7);
  return (0.2 + 0.17 * smooth(0, 0.22, s)) * (1 - 0.94 * smooth(0.42, 1, s)) + 0.012;
};

function dragon(): Body {
  const b = new Body();
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
  // The body, its uv: around it, along it.
  const spine = Array.from({ length: 84 }, (_, i) => at(0, 0, 0.62 + ((LONG - 0.62) * i) / 83));
  b.add(
    tube(spine, (u) => thick(0.62 + (LONG - 0.62) * u), 12),
    1,
    1,
  );
  // Its crest, flame after flame.
  for (let z = 0.95; z < LONG - 0.5; z += 0.19) {
    const r = thick(z);
    const h = 0.1 + r * 0.72;
    b.fin([0, r * 0.8, z - 0.1, 0, r + h, z + 0.2, 0, r * 0.8, z + 0.12], 1.5);
  }
  // The head: the skull, the brow, the muzzle, the nostrils; the jaw, half open; its teeth.
  const lump = (x: number, y: number, z: number, sx: number, sy: number, sz: number, bright = 1.1) =>
    b.add(placed(new SphereGeometry(1, 12, 8), [x, y, z], [0, 0, 0], [sx, sy, sz]), bright);
  lump(0, 0.05, 0.66, 0.24, 0.21, 0.3);
  lump(0, 0.03, 0.3, 0.155, 0.105, 0.33);
  lump(0, 0.075, 0.06, 0.115, 0.075, 0.1, 1.4);
  b.add(placed(new SphereGeometry(1, 10, 6), [0, -0.135, 0.36], [-0.22, 0, 0], [0.12, 0.042, 0.34]), 1.1);
  for (const s of [-1, 1]) {
    lump(s * 0.13, 0.17, 0.5, 0.075, 0.045, 0.12, 1.5);
    // The eyes burn.
    b.add(new SphereGeometry(0.042, 8, 6).translate(s * 0.165, 0.115, 0.45), 9);
    for (let k = 0; k < 4; k++)
      b.fin(
        [
          s * (0.1 - k * 0.004),
          -0.03,
          0.1 + k * 0.11,
          s * (0.1 - k * 0.004),
          -0.11,
          0.12 + k * 0.11,
          s * (0.1 - k * 0.004),
          -0.03,
          0.15 + k * 0.11,
        ],
        2.4,
      );
    // The horns, branched; the ears.
    b.add(
      tube(
        [at(s * 0.12, 0.2, 0.68), at(s * 0.2, 0.4, 0.86), at(s * 0.24, 0.52, 1.14), at(s * 0.2, 0.66, 1.42)],
        (u) => 0.035 * (1 - 0.8 * u),
        6,
      ),
      1.7,
    );
    b.add(
      tube([at(s * 0.215, 0.44, 0.94), at(s * 0.32, 0.6, 1.02), at(s * 0.34, 0.72, 1.14)], (u) => 0.022 * (1 - 0.8 * u), 5),
      1.7,
    );
    b.fin([s * 0.2, 0.12, 0.72, s * 0.42, 0.26, 0.98, s * 0.24, 0.04, 0.9], 1.4);
    // The whiskers, long, trailing.
    b.add(
      tube(
        [
          at(s * 0.1, 0.03, 0.06),
          at(s * 0.34, 0.1, -0.12),
          at(s * 0.62, 0.06, 0.16),
          at(s * 0.74, -0.06, 0.72),
          at(s * 0.62, -0.12, 1.4),
          at(s * 0.7, -0.05, 2),
        ],
        (u) => 0.018 * (1 - 0.7 * u),
        5,
      ),
      2,
    );
    // The mane: long flames back from the cheeks and the nape.
    for (let k = 0; k < 7; k++) {
      const a = -0.6 + k * 0.36;
      const [cx, cy] = [Math.cos(a) * s, Math.sin(a)];
      const [r0, r1] = [0.2, 0.42 + 0.1 * (k % 2)];
      b.fin(
        [
          cx * r0,
          cy * r0 + 0.03,
          0.74,
          cx * r1,
          cy * r1 + 0.05,
          1.22 + 0.16 * (k % 3),
          cx * r0 * 0.9,
          cy * r0 * 0.9 + 0.02,
          1.02,
        ],
        1.25,
      );
    }
    // The legs: a thigh, a shank, four claws; the front pair reaches ahead, the back one trails.
    for (const [z, way] of [
      [2.5, -1],
      [5.9, 1],
    ] as const) {
      const r = thick(z);
      const knee = at(s * (r + 0.32), -r * 0.7 - 0.2, z + way * 0.12);
      const foot = at(s * (r + 0.36), -r * 0.7 - 0.38, z + way * 0.12 - 0.42);
      b.add(
        tube(
          [at(s * r * 0.6, -r * 0.3, z), knee.clone().lerp(at(s * r, -r * 0.4, z), 0.4), knee],
          (u) => 0.11 * (1 - 0.45 * u),
          7,
        ),
        1,
      );
      b.add(
        tube([knee, foot], (u) => 0.06 * (1 - 0.3 * u), 6),
        1,
      );
      for (let k = 0; k < 4; k++) {
        const d = (k - 1.5) * 0.09;
        b.add(
          tube(
            [foot, at(foot.x + d, foot.y - 0.02, foot.z - 0.15), at(foot.x + d * 1.3, foot.y - 0.12, foot.z - 0.22)],
            (u) => 0.026 * (1 - 0.8 * u),
            4,
          ),
          2,
        );
      }
      b.fin(
        [
          s * (r + 0.3),
          -r * 0.7 - 0.16,
          z + way * 0.12,
          s * (r + 0.42),
          -r * 0.7 + 0.12,
          z + 0.46,
          s * (r + 0.24),
          -r * 0.7 - 0.1,
          z + 0.22,
        ],
        1.3,
      );
    }
  }
  // The tail's flame.
  for (let k = 0; k < 7; k++) {
    const a = (k / 6 - 0.5) * 2.4 + Math.PI / 2;
    const l = 0.62 + 0.3 * Math.cos((k / 6 - 0.5) * 2.6);
    b.fin([0, 0, LONG - 0.35, Math.cos(a) * l * 0.5, Math.sin(a) * l * 0.55 - 0.1, LONG + l * 0.85, 0, 0, LONG - 0.05], 1.6);
  }
  return b;
}

const KOI = 1.15;
function koi(): Body {
  const b = new Body();
  const girth = (u: number) => 0.15 * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.08)) ** 0.8 * (1 - 0.55 * u) + 0.012;
  b.add(
    tube(
      Array.from({ length: 16 }, (_, i) => new Vector3(0, 0, (i * 0.86 * KOI) / 15)),
      girth,
      9,
    ),
    1.1,
    0.6,
  );
  for (const s of [-1, 1]) {
    b.fin([s * 0.1, -0.03, 0.24, s * 0.36, -0.07, 0.44, s * 0.3, -0.07, 0.56, s * 0.1, -0.03, 0.38], 1.5);
    b.fin([0, 0, 0.9, 0, s * 0.2, KOI + 0.12, 0, s * 0.05, KOI], 1.6);
    b.fin([0, 0, 0.9, s * 0.17, 0.02, KOI + 0.1, 0, 0, KOI], 1.4);
    b.add(new SphereGeometry(0.02, 6, 5).translate(s * 0.085, 0.05, 0.13), 6);
  }
  b.fin([0, 0.12, 0.3, 0, 0.26, 0.5, 0, 0.13, 0.66], 1.5);
  return b;
}

export interface Holograms {
  mesh: Mesh;
  update(time: number): void;
  dispose(): void;
}

/**
 * The dragon's round: out of the gap beside its tower, along the canyon, back, up the tower, then over the avenue, where
 * only the deck shows it.
 */
export function dragonWay(plan: NeonPlan): Way {
  const L = plan.roof.x0;
  const far = plan.dragon.z1;
  const mid = (plan.roof.z0 + plan.roof.z1) / 2;
  return {
    closed: true,
    points: [
      // Under the maglev's rail, into the canyon.
      [L - 0.3, -1.9, far - 1.5],
      [L - 1.9, -3.2, far + 1.5],
      [L - 4.2, -3.8, far + 2.6],
      [L - 5.2, -4.4, far + 5],
      [L - 4.1, -4.6, mid - 3.4],
      [L - 3.3, -4, mid],
      [L - 3.1, -3.6, mid + 3.2],
      [L - 4.2, -4.4, mid + 5.6],
      [L - 5, -6.2, mid + 4.2],
      [L - 4.7, -7.4, mid - 0.2],
      [L - 3.9, -7.6, mid - 4],
      [L - 3.6, -6.6, far + 4.6],
      // Up around its tower.
      [L - 5.8, -4.7, far + 1.5],
      [L - 8, -2.2, far + 1.3],
      [L - 9.5, 0.6, far],
      [L - 9.6, 2.6, far - 0.6],
      [L - 8.6, 4.9, far + 1.1],
      // Over the avenue and back, then down between the towers.
      [L - 3, 7, far + 1.6],
      [L + 2.6, 7.4, far + 1.9],
      [L + 7.2, 7.8, far + 1.5],
      [L + 10.6, 8.8, far + 2.4],
      [L + 10.2, 10.2, far + 3.6],
      [L + 6, 10.4, far + 2.6],
      [L + 0.4, 8.6, far + 1.6],
      [L - 0.5, 5.6, far - 1.4],
      [L - 0.2, 2.4, far - 4.2],
      [L + 0.05, 0, far - 4],
    ],
  };
}

const SPEED = 3.1;

export function createHolograms(o: { plan: NeonPlan; air: Air; pool: Vector3; lamps: boolean }): Holograms {
  const { plan, air, pool } = o;
  const round: [number, number, number][] = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return [
      pool.x + Math.cos(a) * (0.72 + 0.12 * Math.sin(a * 3)),
      pool.y + 0.75 + 0.14 * Math.sin(a * 2),
      pool.z + Math.sin(a) * (1 + 0.12 * Math.cos(a * 2)),
    ];
  });
  const paths = new Paths([dragonWay(plan), { closed: true, points: round }]);
  const [way, ring] = paths.lengths as [number, number];
  const rate = SPEED / way;
  const parts = [dragon().build(0, 0.02, rate, way, [0.2, 1.35, 2.9], ["#1fe4ff", "#ff2bd6"])];
  for (let k = 0; k < 3; k++)
    parts.push(
      koi().build(
        1,
        k / 3,
        0.62 / ring,
        ring,
        [0.05, 5.5, 5],
        (k === 1 ? ["#ffffff", "#ff5a2a"] : ["#ff6a1a", "#ffd9a0"]) as [string, string],
      ),
    );
  const geometry = merged(parts);
  const material = new ShaderMaterial({
    transparent: true,
    // (The smog stops at its skin: what lies behind it does not veil it.)
    depthWrite: true,
    side: DoubleSide,
    // It hides a part of what is behind it: its colors hold over the bright smog.
    premultipliedAlpha: true,
    vertexShader: /* glsl */ `
${PATHS_GLSL}
uniform float uTime;
uniform float uUnit;
attribute vec2 aLook;
attribute vec4 aSwim;
attribute vec3 aSway;
attribute vec3 aHead;
attribute vec3 aTail;
varying vec2 vUv;
varying vec3 vPlace;
varying vec3 vNormal;
varying vec3 vSight;
varying vec3 vHue;
varying vec2 vLook;
void main() {
  int row = int(aSwim.x + 0.5);
  float z = position.z;
  float head = aSwim.y + uTime * aSwim.z;
  float u = head - z * aSwim.w;
  float d = 0.12 * aSwim.w;
  vec3 at = pathAt(row, u);
  vec3 ahead = normalize(pathAt(row, u + d) - pathAt(row, u - d));
  vec3 side = normalize(cross(ahead, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
  vec3 up = cross(side, ahead);
  // The wave that carries it: nothing at the head, more and more towards the tail.
  float share = smoothstep(0.3, 4.0, z * aSway.y);
  at += side * aSway.x * share * sin(z * aSway.y - uTime * aSway.z) + up * aSway.x * 0.6 * share * cos(z * aSway.y * 0.8 - uTime * aSway.z * 0.9);
  vec3 place = at + side * position.x + up * position.y;
  vNormal = side * normal.x + up * normal.y - ahead * normal.z;
  vUv = uv;
  vLook = aLook;
  vHue = mix(aHead, aTail, smoothstep(0.0, 1.0, z * aSway.y / 13.0));
  vec4 world = modelMatrix * vec4(place, 1.0);
  vPlace = world.xyz * uUnit;
  vSight = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
    fragmentShader: /* glsl */ `
uniform float uTime;
uniform sampler2D uDice;
varying vec2 vUv;
varying vec3 vPlace;
varying vec3 vNormal;
varying vec3 vSight;
varying vec3 vHue;
varying vec2 vLook;
void main() {
  float facing = abs(dot(normalize(vNormal), normalize(vSight)));
  float rim = pow(1.0 - facing, 1.7);
  float light = 0.05 + 0.95 * rim;
  if (vLook.y > 0.0) {
    // Scales, row after row, each half covering the next.
    vec2 g = vec2(vUv.x * 12.0, vUv.y * 118.0 * vLook.y);
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 f = vec2(fract(g.x) - 0.5, fract(g.y));
    float scale = length(vec2(f.x * 1.1, f.y - 0.1));
    float w = fwidth(g.y) + 0.02;
    light += (0.5 * smoothstep(0.16 + w, 0.0, abs(scale - 0.62)) + 0.12 * f.y) * smoothstep(1.6, 0.3, w) + 0.12;
  }
  light *= vLook.x;
  // Lines climbing through it; now and then a slice of it drops out.
  light *= 0.72 + 0.28 * sin(vPlace.y * 58.0 - uTime * 9.0);
  vec4 r = texelFetch(uDice, ivec2(int(vPlace.y * 5.0 + 640.0), int(uTime * 14.0)) & 63, 0);
  vec4 spell = texelFetch(uDice, ivec2(int(uTime * 0.7), 11) & 63, 0);
  light *= spell.x < 0.3 && r.x < 0.3 ? 0.25 : 0.92 + 0.08 * r.y;
  // (Seen from under the deck: this is the mirror's picture, which the black glass dims.)
  if (cameraPosition.y < 0.0) light *= 2.4;
  gl_FragColor = vec4(vHue * (0.03 + light * 2.1) + vec3(light * light * 0.05), min(0.88, 0.56 + 0.3 * light));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    uniforms: {
      uPaths: { value: paths.texture },
      uTime: air.uniforms.uTime,
      uUnit: air.uniforms.uUnit,
      uDice: air.uniforms.uDice,
    },
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  const [head, tail] = [new Color("#1fe4ff"), new Color("#ff2bd6")];
  const lamps = o.lamps
    ? [0.3, 2.9, 5.6, 8.4].map((z) => {
        const color = head.clone().lerp(tail, smooth(0, 1, (z * 1.35) / 13));
        return { z, lamp: air.lamps.add({ at: { x: 0, y: -100, z: 0 }, color, power: 3.6, reach: 5.4, glow: 0.4 }) };
      })
    : [];
  if (o.lamps) air.lamps.add({ at: { x: pool.x, y: pool.y + 1, z: pool.z }, color: "#ff8a3a", power: 1.6, reach: 3, glow: 0.5 });
  const at = new Vector3();
  return {
    mesh,
    update(time) {
      for (const l of lamps) {
        paths.at(0, 0.02 + time * rate - l.z / way, at);
        air.lamps.move(l.lamp, at.x, at.y, at.z);
      }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      paths.dispose();
    },
  };
}
