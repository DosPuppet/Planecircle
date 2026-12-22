/**
 * What the game lies on (PLAN-AA): on each battlefield, a panel of black glass cut into hexagons, a line of light in its
 * player's color around it; a smaller one under each column of piles. The glass mirrors the towers and the clouds, each
 * hexagon a little out of line with the next; beads of rain stand on it; now and then a wave of light crosses it from its
 * edge. It stays dark under the cards: they must stand out.
 */
import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial } from "three";
import type { Bounds } from "../arena";
import { AIR_GLSL, type Air } from "./air";
import type { NeonPlan } from "./plan";
import { SHEEN_GLSL, type Sheen } from "./sheen";
import { ROOF_GLSL, type TrainLight } from "./surface";

/** The glass's top, just under the cards. */
const TOP = -0.002;
/** Across a hexagon, from side to side. */
const HEX = 1.06;
/** The cut of a panel's corners. */
const CUT = 0.42;

/** The corners of a panel, counterclockwise from above. */
export function corners(b: Bounds, cut: number): [number, number][] {
  const c = Math.min(cut, (b.x1 - b.x0) * 0.3, (b.z1 - b.z0) * 0.3);
  return [
    [b.x0 + c, b.z1],
    [b.x1 - c, b.z1],
    [b.x1, b.z1 - c],
    [b.x1, b.z0 + c],
    [b.x1 - c, b.z0],
    [b.x0 + c, b.z0],
    [b.x0, b.z0 + c],
    [b.x0, b.z1 - c],
  ];
}

function panelGeometry(list: Bounds[], deck: number): BufferGeometry {
  const positions: number[] = [];
  const ids: number[] = [];
  const index: number[] = [];
  list.forEach((b, i) => {
    const ring = corners(b, CUT);
    const base = positions.length / 3;
    for (const [x, z] of ring) {
      positions.push(x, TOP, z);
      ids.push(i, 0);
    }
    for (let k = 1; k < ring.length - 1; k++) index.push(base, base + k, base + k + 1);
    // Its side, down to the deck.
    ring.forEach(([x, z], k) => {
      const [nx, nz] = ring[(k + 1) % ring.length] as [number, number];
      const at = positions.length / 3;
      positions.push(x, TOP, z, nx, TOP, nz, nx, deck, nz, x, deck, z);
      for (let n = 0; n < 4; n++) ids.push(i, 1);
      index.push(at, at + 3, at + 2, at, at + 2, at + 1);
    });
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("aPanel", new BufferAttribute(new Float32Array(ids), 2));
  g.setIndex(index);
  return g;
}

const FRAGMENT = /* glsl */ `
${AIR_GLSL}
${SHEEN_GLSL}
${ROOF_GLSL}
varying vec3 vPlace;
flat varying ivec2 vPanel;

/** The hexagon a place is in: from its middle (x, y), its number (z, w). */
vec4 hexAt(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
  return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, c.xy * 2.0) : vec4(h.zw, c.zw * 2.0 + 1.0);
}

void main() {
  vec4 at = uPanelAt[vPanel.x];
  vec3 hue = uPanelColor[vPanel.x];
  if (vPanel.y == 1) {
    gl_FragColor = vec4(hue * 0.5, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  vec2 p = vPlace.xz;
  float px = fwidth(p.x) + 1e-5;
  float edge = -panelEdge(p, at, ${CUT.toFixed(2)});
  vec2 mid = 0.5 * (at.xy + at.zw);
  vec4 hex = hexAt((p - mid) / ${HEX.toFixed(2)});
  vec4 r = dice(ivec2(hex.zw) + 32, 60 + vPanel.x);
  vec2 q = abs(hex.xy);
  // To the hexagon's nearest side (0.5 at its middle).
  float side = 0.5 - max(q.x, dot(q, vec2(0.5, 0.8660254)));
  float w = px / ${HEX.toFixed(2)};
  float joint = smoothstep(0.012 + w, 0.012, side);
  float bevel = smoothstep(0.045 + w, 0.03, side) * (1.0 - joint);
  vec2 out_ = q.x > dot(q, vec2(0.5, 0.8660254)) ? vec2(sign(hex.x), 0.0) : vec2(0.5, 0.8660254) * sign(hex.xy);

  vec3 v = normalize(cameraPosition * uUnit - vPlace);
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 mirror = reflect(-v, up);
  // The beads of rain, and the hexagon's own lean.
  vec4 bead = texture2D(uBeads, p * 0.34);
  float drop = smoothstep(0.03, 0.12, bead.b) * step(0.55, bead.a);
  vec2 lean = (r.xy - 0.5) * 0.9 + bevel * out_ * 2.4 + (bead.rg * 2.0 - 1.0) * drop * 7.0;
  float rough = 0.9 + 1.1 * r.z * r.z;
  vec3 seen = mirrored((vPlace + vec3(lean.x, 0.0, lean.y)) / uUnit, vPlace, mirror, mix(rough + bevel * 4.5, 0.8, drop));
  float facing = max(v.y, 0.0);
  float share = (0.1 + 0.5 * pow(1.0 - facing, 3.0)) * (0.8 + 0.4 * r.w) + bevel * 0.16 + drop * 0.2;
  vec3 col = vec3(0.0035, 0.0045, 0.0085) + seen * share;

  // The line of light around it, a pulse running along; what it sheds inwards.
  float around = (p.x - mid.x) + (p.y - mid.y);
  float run = fract(around * 0.09 - uTime * 0.12);
  col += hue * (0.05 * exp(-edge * 2.2) + 0.2 * exp(-max(edge - 0.07, 0.0) * 13.0)) * (0.65 + 0.35 * r.x);
  // Waves crossing it from the edge, hexagon by hexagon.
  float tile = -panelEdge(mid + vec2(hex.z, hex.w * 1.7320508) * ${(HEX / 2).toFixed(3)}, at, ${CUT.toFixed(2)});
  float wave = fract(tile * 0.09 - uTime * 0.045 + 0.05 * r.x);
  float lit = smoothstep(0.8, 1.0, wave) * smoothstep(1.0, 0.985, wave) * (0.35 + 0.65 * r.y);
  col += hue * lit * (0.012 + 0.1 * smoothstep(0.085, 0.03, side));
  // The joints between them hold a little of its light.
  col = mix(col, hue * 0.03 * exp(-edge * 0.6) + vec3(0.001), joint * 0.85);
  // The lights that sweep the roof, on the glass's film of water.
  col += (spotsOn(vPlace, up) + trainOn(vPlace, up)) * (0.03 + 0.05 * r.z + 0.07 * drop);
  // The tube set in its rim, whole over the joints.
  float line = smoothstep(0.022 + px, 0.022, abs(edge - 0.07));
  col += hue * line * (0.75 + 1.5 * smoothstep(0.82, 1.0, run)) + vec3(0.25) * line * smoothstep(0.9, 1.0, run);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Panels {
  mesh: Mesh;
  dispose(): void;
}

export function createPanels(o: { plan: NeonPlan; air: Air; sheen: Sheen; train: TrainLight }): Panels {
  const { plan } = o;
  const list = [...plan.mats, ...plan.piles].filter((b) => b.x1 - b.x0 > 0);
  const geometry = panelGeometry(list, plan.deck);
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
attribute vec2 aPanel;
uniform float uUnit;
varying vec3 vPlace;
flat varying ivec2 vPanel;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPlace = world.xyz * uUnit;
  vPanel = ivec2(aPanel + 0.5);
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
    fragmentShader: FRAGMENT,
    uniforms: { ...o.air.uniforms, ...o.sheen.uniforms, ...o.train },
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 2;
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
