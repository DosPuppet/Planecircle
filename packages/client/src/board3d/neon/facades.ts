/**
 * The city's walls and roofs (PLAN-AA): every building in one mesh, one shader, nothing drawn from a picture. A wall is
 * cut into bays and floors that fit it; behind each lit window there is a room, seen in its own perspective: a floor under
 * its ceiling lamp, furniture, blinds, someone passing, a television flickering. The openings are set back in the wall and
 * their light spills on the reveals; the wet glass mirrors the lights across the street. What lights a wall from outside is
 * the baked light of the city (`glow.ts`), the moving lamps and the searchlights.
 *
 * Only the faces the camera can see are built: it never moves, and looks down from the near side.
 */
import { BufferAttribute, BufferGeometry, ShaderMaterial, type Texture } from "three";
import { eachLamp } from "../common/lamps";
import { AIR_GLSL, type Air } from "./air";
import { type Building, type NeonPlan, STYLES } from "./plan";

/** What a face is: `road`, the expressway; `pool`, `dance`: the rooftop bar's. */
export const FACE = { wall: 0, roof: 1, street: 2, road: 3, pool: 4, dance: 5 } as const;

/** Faces gathered into one geometry: each its place, its size in units, what it is drawn from. */
export class Faces {
  private positions: number[] = [];
  private normals: number[] = [];
  private walls: number[] = [];
  private ids: number[] = [];
  private index: number[] = [];

  /**
   * A face from its corner, along `u` then `v` (its size and its ways), facing `n`. `from`: where its measures start
   * (floors are counted from the top of the whole wall: a face under a setback goes on counting).
   */
  face(
    at: [number, number, number],
    u: [number, number, number],
    v: [number, number, number],
    n: [number, number, number],
    seed: number,
    style: number,
    kind: number,
    from = 0,
  ): void {
    const base = this.positions.length / 3;
    const w = Math.hypot(...u);
    const h = Math.hypot(...v);
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      this.positions.push(at[0] + u[0] * a + v[0] * b, at[1] + u[1] * a + v[1] * b, at[2] + u[2] * a + v[2] * b);
      this.normals.push(...n);
      this.walls.push(a * w, b * h + from, w, h);
      this.ids.push(seed, style, kind);
    }
    // Counterclockwise from outside.
    this.index.push(base, base + 3, base + 2, base, base + 2, base + 1);
  }

  /** A block: its face towards the viewer, its face towards the middle of the scene, its roof. */
  block(
    b: { x0: number; x1: number; z0: number; z1: number },
    bottom: number,
    top: number,
    seed: number,
    style: number,
    from = 0,
    roof = true,
  ) {
    const { x0, x1, z0, z1 } = b;
    const h = top - bottom;
    this.face([x0, top, z1], [x1 - x0, 0, 0], [0, -h, 0], [0, 0, 1], seed, style, FACE.wall, from);
    if (x1 < 0) this.face([x1, top, z1], [0, 0, z0 - z1], [0, -h, 0], [1, 0, 0], seed + 1, style, FACE.wall, from);
    if (x0 > 0) this.face([x0, top, z0], [0, 0, z1 - z0], [0, -h, 0], [-1, 0, 0], seed + 1, style, FACE.wall, from);
    if (roof) this.face([x0, top, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], [0, 1, 0], seed, style, FACE.roof);
  }

  /** A road through points, `wide` across: how far along it, how far from its middle. */
  ribbon(points: { x: number; y: number; z: number }[], wide: number, seed: number): void {
    let along = 0;
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)] as typeof p;
      const b = points[Math.min(points.length - 1, i + 1)] as typeof p;
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const [sx, sz] = [-(b.z - a.z) / l, (b.x - a.x) / l];
      if (i > 0) {
        const q = points[i - 1] as typeof p;
        along += Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
      }
      for (const s of [-0.5, 0.5]) {
        this.positions.push(p.x + sx * wide * s, p.y, p.z + sz * wide * s);
        this.normals.push(0, 1, 0);
        this.walls.push(along, s * wide, 0, wide);
        this.ids.push(seed, 0, FACE.road);
      }
      if (i > 0) {
        const n = this.positions.length / 3 - 4;
        this.index.push(n, n + 1, n + 3, n, n + 3, n + 2);
      }
    });
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.normals), 3));
    g.setAttribute("aWall", new BufferAttribute(new Float32Array(this.walls), 4));
    g.setAttribute("aId", new BufferAttribute(new Float32Array(this.ids), 3));
    g.setIndex(this.index);
    return g;
  }
}

/** The height of a building's tiers: the tall ones step back as they rise. */
function tiers(b: Building, bottom: number): { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number }[] {
  const tall = b.top > 4;
  if (!tall) return [{ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, y0: bottom, y1: b.top }];
  const out = [];
  const rise = b.top - 2;
  const steps = b.seed % 3;
  let [x0, x1, z0, z1] = [b.x0, b.x1, b.z0, b.z1];
  let y0 = bottom;
  for (let i = 0; i <= steps; i++) {
    const y1 = i === steps ? b.top : 2 + (rise * (i + 1)) / (steps + 1.4);
    out.push({ x0, x1, z0, z1, y0, y1 });
    y0 = y1;
    const cut = 0.12 * Math.min(x1 - x0, z1 - z0);
    [x0, x1, z0, z1] = [x0 + cut, x1 - cut, z0 + cut, z1 - cut];
  }
  return out;
}

/** The walls, the roofs, the streets; `more`: what else is drawn with them (the road, the bar's floors). */
export function cityGeometry(plan: NeonPlan, more: (faces: Faces) => void): BufferGeometry {
  const faces = new Faces();
  more(faces);
  // The nearest first: they hide the others, which then cost nothing.
  const order = [...plan.buildings].sort((a, b) => b.z1 - a.z1 || Math.abs(a.x0 + a.x1) - Math.abs(b.x0 + b.x1));
  for (const b of order) {
    const style = STYLES.indexOf(b.style);
    for (const t of tiers(b, plan.street)) faces.block(t, t.y0, t.y1, b.seed, style, b.top - t.y1);
  }
  const { roof, street } = plan;
  faces.face([roof.x0 - 60, street, roof.z0 - 60], [roof.x1 - roof.x0 + 120, 0, 0], [0, 0, 90], [0, 1, 0], 1, 0, FACE.street);
  return faces.build();
}

const VERTEX = /* glsl */ `
attribute vec4 aWall;
attribute vec3 aId;
uniform float uUnit;
varying vec3 vPlace;
varying vec3 vSide;
varying vec4 vWall;
flat varying ivec3 vId;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPlace = world.xyz * uUnit;
  vSide = normal;
  vWall = aWall;
  vId = ivec3(aId + 0.5);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

/** The styles, in the order of `STYLES`: mega, glass, flats, hive, works. */
const FACADES = /* glsl */ `
// A bay's width, a floor's height; the share of them the opening takes.
const vec4 GRID[5] = vec4[5](
  vec4(1.24, 0.74, 0.8, 0.3), vec4(0.64, 0.72, 0.93, 0.84), vec4(0.98, 0.68, 0.56, 0.6), vec4(0.72, 0.62, 0.66, 0.54), vec4(1.5, 1.05, 0.74, 0.24)
);
// How deep the glass is set, the share of the windows lit, the roughness, the glass's mirror.
const vec4 MAKE[5] = vec4[5](
  vec4(0.09, 0.42, 0.35, 0.5), vec4(0.02, 0.5, 0.2, 1.0), vec4(0.1, 0.46, 0.8, 0.6), vec4(0.08, 0.62, 0.85, 0.5), vec4(0.12, 0.34, 0.6, 0.4)
);
const vec3 SKIN[5] = vec3[5](
  vec3(0.045, 0.055, 0.075), vec3(0.04, 0.05, 0.07), vec3(0.2, 0.19, 0.2), vec3(0.17, 0.13, 0.115), vec3(0.09, 0.105, 0.115)
);
`;

const FRAGMENT = /* glsl */ `
${AIR_GLSL}
${FACADES}
uniform vec3 uEye;
varying vec3 vPlace;
varying vec3 vSide;
varying vec4 vWall;
flat varying ivec3 vId;

/** A neon color, by its number. */
vec3 neonHue(int k) {
  k = k % 6;
  return k == 0 ? vec3(1.0, 0.03, 0.66) : k == 1 ? vec3(0.02, 0.78, 1.0) : k == 2 ? vec3(0.26, 0.11, 1.0)
    : k == 3 ? vec3(1.0, 0.37, 0.02) : k == 4 ? vec3(0.11, 1.0, 0.14) : vec3(1.0, 0.05, 0.12);
}

/** The light inside a room: warm mostly, or cold, or a color of the night. */
vec3 roomTone(float r, int style) {
  if (style < 2) return r < 0.62 ? vec3(0.62, 0.86, 1.0) : r < 0.86 ? vec3(1.0, 0.74, 0.46) : r < 0.94 ? vec3(0.2, 0.95, 0.9) : vec3(1.0, 0.25, 0.7);
  return r < 0.52 ? vec3(1.0, 0.56, 0.24) : r < 0.74 ? vec3(1.0, 0.8, 0.56) : r < 0.84 ? vec3(0.66, 0.86, 1.0)
    : r < 0.9 ? vec3(1.0, 0.2, 0.55) : r < 0.95 ? vec3(0.25, 0.95, 0.75) : vec3(0.5, 0.3, 1.0);
}

/** What the wet glass and the puddles mirror: the lit windows across the way, the glow of the streets. */
vec3 across(vec3 p, vec3 r, float rough, int seed) {
  vec3 far = glowAt(p + r * 2.6);
  // The city opposite, as a wall of windows seven units away.
  float flat_ = max(length(r.xz), 0.12);
  vec3 hit = p + r * (7.0 / flat_);
  vec2 g = vec2(dot(hit.xz, vec2(-r.z, r.x) / flat_), hit.y) * vec2(1.5, 1.35);
  vec4 k = dice(ivec2(floor(g)), seed & 7);
  vec2 f = abs(fract(g) - 0.5);
  float lit = step(0.62, k.x) * smoothstep(0.48, 0.3, max(f.x, f.y)) * step(hit.y, 8.0);
  return far * 0.9 + roomTone(k.y, 2) * lit * (0.5 + k.z) * 0.5 * (1.0 - rough);
}

#ifdef ROOMS
/** The room behind a window: \`at\` where the sight crosses the glass (from the bay's middle), \`way\` its way in. */
vec3 room(vec2 at, vec2 way, vec2 cell, vec4 r, vec4 k, ivec2 c, int seed, vec3 tone) {
  vec3 box = vec3(cell * vec2(0.49, 0.47), mix(0.6, 1.5, r.y));
  way += vec2(1e-4);
  vec2 reach = (sign(way) * box.xy - at) / way;
  float near = min(min(reach.x, reach.y), box.z);
  vec3 hit = vec3(at + way * near, near);
  vec3 lamp = vec3((k.z - 0.5) * box.x, -box.y * 0.86, box.z * 0.45);
  vec3 d = lamp - hit;
  float fall = 0.16 / (0.05 + dot(d, d));
  vec3 paint;
  if (near == reach.y && way.y > 0.0) {
    // The floor, its furniture.
    vec4 f = dice(ivec2(floor(hit.xz * vec2(4.5, 5.0))) + c * 5, seed + 3);
    paint = mix(vec3(0.5, 0.42, 0.34), vec3(0.3, 0.32, 0.36), step(0.5, k.x));
    paint *= f.x > 0.62 ? 0.25 + 0.5 * f.y : 1.0;
  } else if (near == box.z) {
    vec4 f = dice(ivec2(floor(hit.xy * vec2(5.0, 6.0))) + c * 7, seed + 5);
    paint = vec3(0.62) * (f.x > 0.7 ? 0.3 + 0.7 * f.y : 1.0);
  } else paint = vec3(0.55);
  vec3 col = tone * paint * fall * 1.5;
  // A television, its light changing.
  if (k.x < 0.12) {
    vec4 f = dice(ivec2(int(uTime * 6.0 + k.y * 50.0), c.x), seed + 9);
    col = col * 0.3 + mix(vec3(0.2, 0.45, 1.0), vec3(0.7, 0.8, 1.0), f.y) * (0.25 + 0.55 * f.x) * paint * 0.16 / (0.06 + dot(hit - vec3(0.0, box.y * 0.3, box.z), hit - vec3(0.0, box.y * 0.3, box.z)));
  }
  // Someone, close to the window.
  if (k.y < 0.13) {
    vec2 b = at + way * 0.14 - vec2((k.w - 0.5) * box.x * 1.2 + 0.05 * sin(uTime * 0.7 + k.x * 40.0), box.y * 0.36);
    float body = smoothstep(0.075, 0.05, length(vec2(b.x, max(0.0, abs(b.y) - 0.16))));
    float head = smoothstep(0.055, 0.04, length(b + vec2(0.0, 0.28)));
    col *= 1.0 - 0.9 * max(body, head);
  }
  return col;
}
#endif

void wall(vec3 nrm, vec3 v) {
  int seed = vId.x;
  int style = vId.y;
  vec4 grid = GRID[style];
  vec4 make = MAKE[style];
  // The sight, along the wall and into it.
  vec3 side = vec3(nrm.z, 0.0, -nrm.x);
  vec2 way = vec2(dot(-v, side), v.y) / max(dot(v, nrm), 0.08);
  float cols = max(1.0, floor(vWall.z / grid.x + 0.3));
  vec2 cell = vec2(vWall.z / cols, grid.y);
  vec2 q = vec2(vWall.x, vWall.y - 0.32);
  vec2 g = q / cell;
  ivec2 c = ivec2(floor(g));
  vec2 at = (fract(g) - 0.5) * cell;
  vec2 w = max(fwidth(vWall.xy), vec2(1e-4));
  vec4 r = dice(c, seed);
  vec4 k = dice(c + ivec2(17, 5), seed + 1);
  vec2 open = 0.5 * cell * grid.zw;
  if (style == 3) {
    // The warren: no two openings alike.
    open *= vec2(0.62 + 0.6 * k.z, 0.7 + 0.5 * k.w);
    at.x += (k.x - 0.5) * cell.x * 0.2;
  }
  float hole = q.y < 0.0 ? 0.0 : clamp(min((open.x - abs(at.x)) / w.x, (open.y - abs(at.y)) / w.y) + 0.5, 0.0, 1.0);
  vec2 in_ = at + way * make.x;
  float glass = hole * clamp(min((open.x - abs(in_.x)) / w.x, (open.y - abs(in_.y)) / w.y) + 0.5, 0.0, 1.0);

  // Lit: window by window, or by whole floors in the offices; now and then one goes on or off.
  float late = dice(ivec2(c.x + int(floor(uTime * 0.11 + r.w * 40.0)), c.y), seed + 2).x;
  float share = style == 1 ? (dice(ivec2(3, c.y), seed).x < make.y ? 0.88 : 0.07) : make.y;
  float lit = step(mix(r.x, late, step(r.z, 0.12)), share);
  vec3 tone = roomTone(style == 1 ? dice(ivec2(5, c.y), seed).y * 0.8 : r.w, style);

  // The wall: its plates or its plaster, streaked by the rain.
  float streak = texture2D(uNoise, vec2(q.x * 0.21 + float(seed) * 0.13, q.y * 0.017)).g;
  float grain = texture2D(uNoise, q * 0.33).b;
  vec3 skin = SKIN[style] * (0.6 + 0.8 * dice(ivec2(1, 1), seed).x) * (0.55 + 0.9 * streak) * (0.8 + 0.4 * grain);
  if (style == 0) {
    // Plates, their joints.
    vec2 plate = vec2(q.x / cell.x, q.y / (cell.y * 2.0));
    vec2 j = abs(fract(plate) - 0.5) * vec2(cell.x, cell.y * 2.0);
    vec2 edge = 0.5 * vec2(cell.x, cell.y * 2.0) - j;
    skin *= 0.7 + 0.6 * dice(ivec2(floor(plate)), seed + 4).x;
    skin *= 0.35 + 0.65 * smoothstep(0.0, 0.03, min(edge.x, edge.y));
  } else if (style == 4) skin *= 0.7 + 0.45 * sin(q.x * 42.0);
  else if (style != 1) skin *= 1.0 - 0.45 * smoothstep(0.06, 0.0, abs(at.y - 0.5 * cell.y));

  vec3 light = glowAt(vPlace + nrm * 0.8) + beamsOn(vPlace, nrm) + skyOn(nrm);
  #ifdef LAMPS
  ${eachLamp(
    "solid",
    "vPlace.xz",
    `vec3 d = uLampAt[i].xyz - vPlace;
    float d2 = dot(d, d);
    float reach = uLampAt[i].w;
    if (d2 > reach * reach) continue;
    light += uLampColor[i].rgb * lampFall(d2, reach) * max(0.0, dot(nrm, d) * inversesqrt(d2 + 1e-4) + 0.15) * 0.4;`,
  )}
  #endif
  vec3 col = skin * light;
  vec3 mirror = reflect(-v, nrm);
  float grazing = pow(1.0 - max(dot(v, nrm), 0.0), 3.0);
  col += across(vPlace, mirror, make.z, seed) * (0.02 + 0.16 * grazing) * (1.0 - make.z);

  if (hole > 0.0) {
    vec3 reveal = skin * light * 0.45 + lit * tone * 0.1;
    // The panes are never quite in line: each mirrors a little elsewhere.
    vec3 tilt = normalize(mirror + side * (k.x - 0.5) * 0.12 + vec3(0.0, (k.y - 0.5) * 0.12, 0.0));
    vec3 pane = across(vPlace, tilt, 0.0, seed) * make.w * (0.07 + 0.5 * grazing);
    if (lit > 0.0) {
      #ifdef ROOMS
      vec3 inside = room(in_, way, cell, r, k, c, seed, tone);
      #else
      vec3 inside = tone * (0.35 + 0.5 * k.z) * (0.6 + 0.5 * at.y / open.y);
      #endif
      // Blinds, drawn more or less.
      if (k.w < 0.36) {
        float drawn = open.y * (2.0 * fract(k.w * 23.0) - 0.8);
        float slat = 0.8 + 0.2 * sin(in_.y * 90.0);
        inside = mix(inside, tone * 0.34 * slat, step(in_.y, drawn));
      }
      pane += inside * (style == 1 ? 0.95 : 1.35);
    }
    if (style == 2 || style == 3) pane *= smoothstep(0.0, w.x * 1.5, abs(in_.x) - 0.012);
    col = mix(col, mix(reveal, pane, glass), hole);
  }
  if (style == 0) {
    // Lines of light running up the plates.
    float line = abs(fract(g.x + 0.5) - 0.5) * cell.x;
    int nth = int(floor(g.x + 0.5));
    if (nth > 0 && nth < int(cols) && ((nth + seed) & 1) == 0) {
      float run = fract(vWall.y * 0.045 + uTime * 0.09 + dice(ivec2(nth, 9), seed).x);
      vec3 hue = neonHue(seed + 1);
      col += hue * (0.35 + 2.6 * smoothstep(0.86, 1.0, run)) * smoothstep(0.024 + w.x, 0.02, line) + hue * 0.05 * exp(-line * 9.0);
    }
  } else if (style == 1 && q.y < 0.0) col += neonHue(seed) * 1.4 * smoothstep(0.05, 0.03, abs(vWall.y - 0.2));
  gl_FragColor = vec4(col, 1.0);
}

void roofing(vec3 nrm, vec3 v) {
  int seed = vId.x;
  vec2 p = vWall.xy;
  vec2 size = vWall.zw;
  vec2 rim = min(p, size - p);
  float edge = min(rim.x, rim.y);
  vec4 noise = texture2D(uNoise, vPlace.xz * 0.13);
  float grain = texture2D(uNoise, vPlace.xz * 0.9).b;
  float wet = smoothstep(0.44, 0.56, noise.r * 0.6 + noise.g * 0.4);
  vec3 skin = mix(vec3(0.085, 0.085, 0.095), vec3(0.13, 0.125, 0.12), noise.g) * (0.6 + 0.8 * grain);
  // Sheets of bitumen, their seams.
  vec2 sheet = vec2(p.x / 1.1, p.y / 3.4 + 0.5 * mod(floor(p.x / 1.1), 2.0));
  vec2 seam = abs(fract(sheet) - 0.5) * vec2(1.1, 3.4);
  skin *= 0.75 + 0.5 * dice(ivec2(floor(sheet)), seed).x;
  skin *= 0.6 + 0.4 * smoothstep(0.0, 0.03, min(0.55 - seam.x, 1.7 - seam.y));
  skin *= mix(1.0, 0.5, wet);
  vec3 light = glowAt(vPlace + vec3(0.0, 0.7, 0.0)) + beamsOn(vPlace, nrm) + skyOn(nrm);
  vec3 shine = vec3(0.0);
  #ifdef LAMPS
  ${eachLamp(
    "solid",
    "vPlace.xz",
    `vec3 d = uLampAt[i].xyz - vPlace;
    float d2 = dot(d, d);
    float reach = uLampAt[i].w;
    if (d2 > reach * reach) continue;
    vec3 L = d * inversesqrt(d2 + 1e-4);
    vec3 lamp = uLampColor[i].rgb * lampFall(d2, reach);
    light += lamp * max(0.0, L.y + 0.1) * 0.4;
    float h = max(normalize(L + v).y, 0.0);
    shine += lamp * pow(h, mix(30.0, 600.0, wet)) * mix(0.3, 5.0, wet);`,
  )}
  #endif
  vec3 mirror = reflect(-v, normalize(nrm + vec3(noise.b - 0.5, 0.0, grain - 0.5) * 0.12));
  vec3 col = skin * light + shine * 0.12 + glowAt(vPlace + mirror * 1.6) * (0.03 + 0.22 * wet);
  // Skylights over a lit hall on some.
  if (seed % 5 == 2 && min(size.x, size.y) > 2.5) {
    vec2 o = abs(p - size * vec2(0.68, 0.3)) - vec2(0.8, 0.45);
    float in_ = max(o.x, o.y);
    if (in_ < 0.0) {
      vec2 b = abs(fract(p * vec2(2.5, 2.2)) - 0.5);
      col = roomTone(dice(ivec2(2, 2), seed).y, 2) * (0.7 + 0.5 * grain) * smoothstep(0.48, 0.42, max(b.x, b.y)) + 0.02;
    }
  }
  gl_FragColor = vec4(col * smoothstep(0.0, 0.12, edge), 1.0);
}

void streets(vec3 v) {
  // So far below that only its lights show: the lanes, the cars, the shops' glare on the wet ground.
  vec2 p = vPlace.xz;
  vec4 noise = texture2D(uNoise, p * 0.09);
  vec3 col = glowAt(vPlace + vec3(0.0, 1.0, 0.0)) * (0.12 + 0.3 * noise.g * noise.g);
  for (int k = 0; k < 2; k++) {
    vec2 q = k == 0 ? p : p.yx;
    float lane = floor(q.x / 0.7);
    vec4 r = dice(ivec2(int(lane), k), 40);
    float along = q.y / 1.6 + uTime * (r.x > 0.5 ? 1.0 : -1.0) * (0.9 + r.y) + r.z * 9.0;
    vec4 car = dice(ivec2(int(floor(along)), int(lane)), 41 + k);
    vec2 f = vec2(fract(q.x / 0.7) - 0.5, (fract(along) - 0.5) * 2.2);
    col += (r.x > 0.5 ? vec3(1.0, 0.86, 0.6) : vec3(1.0, 0.07, 0.04)) * step(0.55, car.x) * step(0.45, r.w) * exp(-dot(f, f) * 26.0) * 5.0;
  }
  gl_FragColor = vec4(col, 1.0);
}

void road() {
  // Two lanes each way: headlights towards one end, taillights towards the other, their glare on the wet asphalt.
  vec2 q = vWall.xy;
  float lane = floor(q.y / 0.36);
  bool towards = q.y > 0.0;
  vec4 r = dice(ivec2(int(lane) + 9, 3), 44);
  float along = q.x / 1.5 + uTime * (towards ? 1.0 : -1.0) * (1.3 + r.y * 0.9) + r.z * 9.0;
  vec4 car = dice(ivec2(int(floor(along)), int(lane) + 9), 45);
  vec2 f = vec2((fract(along) - 0.5) * 1.5, q.y - (lane + 0.5) * 0.36);
  float grain = texture2D(uNoise, q * 0.5).g;
  vec3 col = vec3(0.03, 0.032, 0.038) * (0.6 + 0.8 * grain) * (glowAt(vPlace + vec3(0.0, 0.8, 0.0)) + 0.25);
  // Sodium lamps over it, one every four units.
  float mast = (fract(q.x / 4.0) - 0.5) * 4.0;
  col += vec3(1.0, 0.5, 0.14) * (0.05 + 0.34 * exp(-mast * mast * 0.9)) * (0.4 + 0.6 * grain);
  col += vec3(0.5) * step(abs(abs(q.y) - 0.36), 0.012) * step(0.4, fract(q.x * 1.4)) * 0.2 + vec3(0.8, 0.5, 0.1) * step(abs(q.y), 0.025) * 0.3;
  if (car.x > 0.36) {
    vec2 body = abs(f - vec2(0.0, 0.0)) - vec2(0.24, 0.095);
    col = mix(col, vec3(0.012) + 0.05 * car.yzw * glowAt(vPlace), step(max(body.x, body.y), 0.0));
    float nose = towards ? -0.25 : 0.25;
    vec2 a = vec2(f.x - nose, abs(f.y) - 0.065);
    vec2 b = vec2(f.x + nose, abs(f.y) - 0.065);
    float ahead = max(0.0, (f.x - nose) * sign(nose));
    col += vec3(1.0, 0.92, 0.76) * (6.0 * exp(-dot(a, a) * 900.0) + 0.9 * exp(-ahead * 3.0) * smoothstep(0.0, 0.06, ahead) * exp(-f.y * f.y * (60.0 / (1.0 + ahead * 6.0))));
    col += vec3(1.0, 0.05, 0.03) * (5.0 * exp(-dot(b, b) * 900.0) + 0.35 * exp(-dot(b, b) * 22.0));
  }
  gl_FragColor = vec4(col, 1.0);
}

void pool(vec3 v) {
  // Lit from under: the light the ripples gather on its floor, the tiles.
  vec2 p = vWall.xy;
  vec2 rim = min(p, vWall.zw - p);
  float edge = min(rim.x, rim.y);
  vec2 q = p + 0.05 * (texture2D(uNoise, p * 0.4 + uTime * 0.03).rg - 0.5);
  float a = texture2D(uNoise, q * 0.55 + vec2(uTime * 0.021, uTime * 0.013)).r;
  float b = texture2D(uNoise, q * 0.71 - vec2(uTime * 0.017, uTime * 0.024) + 0.4).r;
  float web = exp(-abs(a - b) * 22.0);
  vec2 tile = abs(fract(q / 0.16) - 0.5);
  vec3 col = vec3(0.008, 0.34, 0.5) * (0.6 + 0.85 * web * web) * (0.85 + 0.15 * step(max(tile.x, tile.y), 0.45));
  col += vec3(0.1, 0.9, 1.0) * exp(-edge * 9.0) * 0.8 + glowAt(vPlace + vec3(0.0, 1.0, 0.0)) * 0.05;
  gl_FragColor = vec4(edge < 0.05 ? vec3(0.4, 0.45, 0.5) * 0.6 : col, 1.0);
}

void dance() {
  // Squares of light, changing to the beat.
  vec2 g = vWall.xy / vWall.zw * vec2(7.0, 6.0);
  vec2 f = abs(fract(g) - 0.5);
  float beat = uTime * 1.9;
  ivec2 c = ivec2(floor(g));
  vec4 r = dice(c, 50 + (int(floor(beat)) & 31));
  float ring = fract(length(g - vec2(3.5, 3.0)) * 0.22 - beat * 0.5);
  vec3 col = neonHue(int(r.x * 5.99)) * (r.y > 0.45 ? 1.5 : 0.18) * (0.45 + 0.55 * exp(-fract(beat) * 2.5)) + vec3(0.9, 0.95, 1.0) * smoothstep(0.8, 1.0, ring) * 0.35;
  gl_FragColor = vec4(col * smoothstep(0.49, 0.42, max(f.x, f.y)) + 0.012, 1.0);
}

void main() {
  vec3 nrm = normalize(vSide);
  vec3 v = normalize(uEye - vPlace);
  if (vId.z == ${FACE.wall}) wall(nrm, v);
  else if (vId.z == ${FACE.roof}) roofing(nrm, v);
  else if (vId.z == ${FACE.road}) road();
  else if (vId.z == ${FACE.pool}) pool(v);
  else if (vId.z == ${FACE.dance}) dance();
  else streets(v);
  #ifdef HAZE
  gl_FragColor.rgb = hazed(gl_FragColor.rgb, vPlace, uEye);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * The city's material. `rooms`: a room behind each lit window; `lamps`: the moving lamps light it; `haze`: the smog's own
 * GLSL (`hazed`), where no air is marched after the scene.
 */
export function cityMaterial(
  air: Air,
  eye: { value: unknown },
  o: { rooms: boolean; lamps: boolean; haze?: string },
): ShaderMaterial {
  const defines: Record<string, string> = {};
  if (o.rooms) defines.ROOMS = "";
  if (o.lamps) defines.LAMPS = "";
  if (o.haze) defines.HAZE = "";
  return new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: o.haze
      ? FRAGMENT.replace("/** A neon color, by its number. */", `${o.haze}\n/** A neon color, by its number. */`)
      : FRAGMENT,
    uniforms: { ...(air.uniforms as Record<string, { value: unknown }>), uEye: eye } as Record<
      string,
      { value: Texture | unknown }
    >,
    defines,
  });
}
