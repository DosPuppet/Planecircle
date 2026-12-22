/**
 * The shadows of the tavern's flames (PLAN-AB), baked when the hall is built: what stands is flattened onto the table's
 * top and onto the floor from the light of each flame, several times from places next to each other (a flame is not a
 * point: its shadows soften as they get longer). One map for each of the two planes: what each of the hearth's three
 * places sees of it (rgb), and the share of the candles' light left there (a). A frame then costs one lookup, whatever
 * the number of flames, and the hearth's shadows still dance: its places brighten and dim in turn.
 */
import {
  AddEquation,
  type BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  Group,
  HalfFloatType,
  KeepStencilOp,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  NotEqualStencilFunc,
  OneFactor,
  OrthographicCamera,
  ReplaceStencilOp,
  ShaderMaterial,
  type Sphere,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { MAX_LAMPS } from "../common/lamps";
import { sequence } from "../common/noise";
import { FLOOR, type TavernPlan, TOP } from "./plan";
import type { Room } from "./room";

/** Texels per unit on the table and on the floor; the places tried in each part of the hearth's fire, in each flame. */
export interface ShadowDetail {
  table: number;
  floor: number;
  fire: number;
  flame: number;
}

const LEVELS = [TOP, FLOOR] as const;
/** How far from the table the floor's map goes: at the sides, beyond, on the near side. */
const AROUND = { side: 8.4, far: 5, near: 1.6 } as const;

const FALL = /* glsl */ `
float fallAt(vec3 from, vec2 q, float level, float reach) {
  vec3 d = vec3(from.x - q.x, from.y - level, from.z - q.y);
  float d2 = dot(d, d);
  float edge = max(0.0, 1.0 - d2 / (reach * reach));
  return edge * edge / (d2 + 0.03) * max(0.0, d.y) / sqrt(d2 + 1e-4);
}`;

export class FlameShadows {
  private maps: WebGLRenderTarget[] = [];

  constructor(
    private renderer: WebGLRenderer,
    private room: Room,
  ) {}

  /**
   * Bakes both maps. `hearth`: the three parts of its fire, each a middle and how far it spreads; `casters`: the shapes
   * that cast shadows (plan units).
   */
  bake(plan: TavernPlan, detail: ShadowDetail, hearth: { at: Vector3; spread: number }[], casters: BufferGeometry[]): void {
    this.dispose();
    const { renderer, room } = this;
    const u = room.uniforms;
    const { table } = plan;
    const planes = [
      { x0: table.x0, z0: table.z0, x1: table.x1, z1: table.z1, density: detail.table },
      {
        x0: table.x0 - AROUND.side,
        z0: table.z0 - AROUND.far,
        x1: table.x1 + AROUND.side,
        z1: table.z1 + AROUND.near,
        density: detail.floor,
      },
    ] as const;
    const target = renderer.getRenderTarget();
    const auto = renderer.autoClear;
    const cleared = { color: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha() };
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const at = new Vector4();
    const cast = new ShaderMaterial({
      vertexShader: /* glsl */ `
uniform vec3 uFrom;
uniform float uLevel;
uniform vec4 uAt;
varying float vHeight;
void main() {
  // The foot of the light's line through the vertex, in homogeneous coordinates: what is above the flame is cut away.
  float drop = uFrom.y - position.y;
  vec2 q = uFrom.xz * drop + (position.xz - uFrom.xz) * (uFrom.y - uLevel);
  vHeight = position.y;
  gl_Position = vec4((q - uAt.xy * drop) * uAt.zw * 2.0 - drop, 0.0, drop);
}`,
      fragmentShader: /* glsl */ `
uniform vec3 uFrom;
uniform float uLevel;
uniform vec4 uAt;
uniform vec2 uSize;
uniform vec4 uShare;
uniform float uReach;
varying float vHeight;
${FALL}
void main() {
  if (vHeight < uLevel + 0.004) discard;
  gl_FragColor = uReach > 0.0 ? uShare * fallAt(uFrom, uAt.xy + gl_FragCoord.xy / uSize / uAt.zw, uLevel, uReach) : uShare;
}`,
      uniforms: {
        uFrom: { value: new Vector3() },
        uLevel: { value: 0 },
        uAt: { value: at },
        uSize: { value: new Vector2() },
        uShare: { value: new Vector4() },
        uReach: { value: 0 },
      },
      side: DoubleSide,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneFactor,
      transparent: true,
      // From one place of a flame, a shadow counts once, however many things cast it.
      stencilWrite: true,
      stencilFunc: NotEqualStencilFunc,
      stencilFail: KeepStencilOp,
      stencilZFail: KeepStencilOp,
      stencilZPass: ReplaceStencilOp,
    });
    const settle = new ShaderMaterial({
      vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: /* glsl */ `
uniform sampler2D tLost;
uniform vec4 uAt;
uniform vec2 uSize;
uniform float uLevel;
uniform vec4 uLampAt[${MAX_LAMPS}];
uniform vec4 uLampColor[${MAX_LAMPS}];
uniform int uFixed;
${FALL}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec2 edge = ivec2(uSize) - 1;
  vec4 lost = texelFetch(tLost, at, 0) * 2.0;
  lost += texelFetch(tLost, clamp(at + ivec2(1, 0), ivec2(0), edge), 0) + texelFetch(tLost, clamp(at - ivec2(1, 0), ivec2(0), edge), 0);
  lost += texelFetch(tLost, clamp(at + ivec2(0, 1), ivec2(0), edge), 0) + texelFetch(tLost, clamp(at - ivec2(0, 1), ivec2(0), edge), 0);
  lost /= 6.0;
  vec2 q = uAt.xy + gl_FragCoord.xy / uSize / uAt.zw;
  float all = 1e-5;
  for (int i = 0; i < uFixed; i++)
    all += dot(uLampColor[i].rgb, vec3(0.3, 0.5, 0.2)) * fallAt(uLampAt[i].xyz, q, uLevel, uLampAt[i].w);
  gl_FragColor = 1.0 - clamp(vec4(lost.rgb, lost.a / all), 0.0, 1.0);
}`,
      uniforms: {
        tLost: { value: null },
        uAt: { value: at },
        uSize: { value: new Vector2() },
        uLevel: { value: 0 },
        uLampAt: u.uLampAt,
        uLampColor: u.uLampColor,
        uFixed: u.uFixed,
      },
      depthTest: false,
      depthWrite: false,
    });
    const quad = new FullScreenQuad(settle);
    const shapes = casters.map((geometry) => {
      const mesh = new Mesh(geometry, cast);
      mesh.frustumCulled = false;
      const group = new Group();
      group.add(mesh);
      // (Which flames reach it.)
      geometry.computeBoundingSphere();
      const { center, radius } = geometry.boundingSphere as Sphere;
      return { group, x: center.x, z: center.z, r: radius };
    });
    const c = cast.uniforms as {
      uFrom: { value: Vector3 };
      uLevel: { value: number };
      uSize: { value: Vector2 };
      uShare: { value: Vector4 };
      uReach: { value: number };
    };
    const s = settle.uniforms as { tLost: { value: unknown }; uSize: { value: Vector2 }; uLevel: { value: number } };
    planes.forEach((p, k) => {
      const w = Math.round((p.x1 - p.x0) * p.density);
      const h = Math.round((p.z1 - p.z0) * p.density);
      at.set(p.x0, p.z0, 1 / (p.x1 - p.x0), 1 / (p.z1 - p.z0));
      const level = LEVELS[k] as number;
      const lost = new WebGLRenderTarget(w, h, {
        type: HalfFloatType,
        minFilter: NearestFilter,
        magFilter: NearestFilter,
        stencilBuffer: true,
      });
      renderer.setRenderTarget(lost);
      renderer.clear(true, true, true);
      c.uLevel.value = level;
      c.uSize.value.set(w, h);
      let mark = 0;
      const throwFrom = (x: number, y: number, z: number, reach: number) => {
        if (y <= level + 0.02) return;
        mark++;
        if (mark > 255) {
          renderer.clear(false, false, true);
          mark = 1;
        }
        cast.stencilRef = mark;
        c.uFrom.value.set(x, y, z);
        for (const o of shapes) if (Math.hypot(o.x - x, o.z - z) < reach + o.r) renderer.render(o.group, camera);
      };
      const random = sequence(97 + k);
      const around = (spread: number, i: number, n: number): [number, number, number] => {
        // Spread evenly on a ball.
        const y = 1 - (2 * (i + 0.5)) / n;
        const a = i * 2.39996 + random() * 0.6;
        const r = Math.sqrt(1 - y * y) * spread * (0.55 + 0.45 * random());
        return [Math.cos(a) * r, y * spread, Math.sin(a) * r];
      };
      c.uReach.value = 0;
      hearth.forEach((part, n) => {
        c.uShare.value.set(0, 0, 0, 0).setComponent(n, 1 / detail.fire);
        for (let i = 0; i < detail.fire; i++) {
          const [dx, dy, dz] = around(part.spread, i, detail.fire);
          throwFrom(part.at.x + dx, part.at.y + dy, part.at.z + dz, 100);
        }
      });
      for (let i = 0; i < u.uFixed.value; i++) {
        const lamp = u.uLampAt.value[i] as Vector4;
        const color = u.uLampColor.value[i] as Vector4;
        c.uReach.value = lamp.w;
        c.uShare.value.set(0, 0, 0, (0.3 * color.x + 0.5 * color.y + 0.2 * color.z) / detail.flame);
        for (let n = 0; n < detail.flame; n++) {
          const [dx, dy, dz] = detail.flame > 1 ? around(0.045, n, detail.flame) : [0, 0, 0];
          throwFrom(lamp.x + dx, lamp.y + dy, lamp.z + dz, lamp.w);
        }
      }
      const map = new WebGLRenderTarget(w, h, {
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: LinearMipmapLinearFilter,
        magFilter: LinearFilter,
      });
      map.texture.anisotropy = 4;
      s.tLost.value = lost.texture;
      s.uSize.value.set(w, h);
      s.uLevel.value = level;
      renderer.setRenderTarget(map);
      quad.render(renderer);
      lost.dispose();
      this.maps.push(map);
      const [seen, where] = k === 0 ? [u.uTableSeen, u.uTableAt] : [u.uFloorSeen, u.uFloorAt];
      seen.value = map.texture;
      where.value.copy(at);
    });
    renderer.setRenderTarget(target);
    renderer.autoClear = auto;
    renderer.setClearColor(cleared.color, cleared.alpha);
    cast.dispose();
    settle.dispose();
    quad.dispose();
  }

  dispose(): void {
    for (const m of this.maps) m.dispose();
    this.maps = [];
  }
}
