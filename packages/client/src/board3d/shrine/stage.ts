/**
 * The shrine's stage (PLAN-X X1, rebuilt in PLAN-Z), after Itsukushima's: a deck of hinoki planks over the water,
 * polished by feet and damp with the night (the lanterns shine in it), its edge beams bound in bronze, vermilion
 * railings with rounded rails and bronze finials, pillars down to the seabed. The railings stand on the left, right and
 * far sides only: seen from the camera, anything raised on the near side would rise into your battlefield.
 */
import {
  BoxGeometry,
  CylinderGeometry,
  Mesh,
  PlaneGeometry,
  Vector3,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { ArenaMaterial } from "../assets";
import { type Joinery, tube } from "../common/kit";
import { tiledMaterial } from "../common/materials";
import { hash } from "../common/noise";
import { finial } from "./buildings";
import { PAINTS, snowRidge, swept } from "./kit";
import type { Night } from "./night";
import type { ShrinePlan, Spot } from "./plan";
import { surface } from "./surface";

const RAIL_H = 0.4;
const INSET = 0.13;
/** Half the opening in the right railing where the bridge to the island starts. */
export const BRIDGE_HALF = 0.36;
/** The lanterns hang this far from their post, over the walkway, and this high over the deck (their middle). */
export const HOOK = { out: 0.16, height: 0.44 };

/**
 * The railings' runs (from, to; x, z): the left side, the far side, the right side cut by the bridge's opening; none on
 * the near side.
 */
export function railRuns(plan: ShrinePlan): [number, number, number, number][] {
  const { x0, x1, z0, z1 } = plan.stage;
  return [
    [x0 + INSET, z1 - 0.5, x0 + INSET, z0 + INSET],
    [x0 + INSET, z0 + INSET, x1 - INSET, z0 + INSET],
    [x1 - INSET, z0 + INSET, x1 - INSET, plan.bridge.z - BRIDGE_HALF],
    [x1 - INSET, plan.bridge.z + BRIDGE_HALF, x1 - INSET, z1 - 0.5],
  ];
}

/** The railings' posts, about a unit apart, each run's ends included (once each). */
export function railPosts(plan: ShrinePlan): [number, number][] {
  const posts: [number, number][] = [];
  for (const [ax, az, bx, bz] of railRuns(plan)) {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.05));
    for (let i = 0; i <= n; i++) {
      const p: [number, number] = [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n];
      if (!posts.some(([x, z]) => Math.hypot(x - p[0], z - p[1]) < 0.01)) posts.push(p);
    }
  }
  return posts;
}

/** The posts under the deck's edge (their middles), standing in the water. */
export function pillars(plan: ShrinePlan): Spot[] {
  const { x0, x1, z0, z1 } = plan.stage;
  const spots: Spot[] = [];
  const along = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.6));
    for (let i = 0; i < n; i++) spots.push({ x: ax + ((bx - ax) * i) / n, z: az + ((bz - az) * i) / n });
  };
  along(x0 + 0.1, z1 - 0.1, x0 + 0.1, z0 + 0.1);
  along(x0 + 0.1, z0 + 0.1, x1 - 0.1, z0 + 0.1);
  along(x1 - 0.1, z0 + 0.1, x1 - 0.1, z1 - 0.1);
  along(x1 - 0.1, z1 - 0.1, x0 + 0.1, z1 - 0.1);
  return spots;
}

export interface Stage {
  deck: Mesh;
  dispose(): void;
}

/** The most battlefields the deck shades itself around (four players). */
const MATS = 4;

/** The stage: its deck (returned), all the rest among the painted `works`. */
export function createStage(o: {
  plan: ShrinePlan;
  works: Joinery;
  materials: Record<string, ArenaMaterial>;
  night: Night;
  snow: number;
}): Stage {
  const { plan, works, snow } = o;
  const { x0, x1, z0, z1 } = plan.stage;
  const w = x1 - x0;
  const d = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;

  const planks = tiledMaterial(o.materials.stage, 5.4, "#c79f78");
  for (const t of [planks.map, planks.normalMap, planks.aoMap])
    if (t) {
      t.rotation = Math.PI / 2;
      t.anisotropy = 8;
    }
  const beds = [...plan.mats, ...plan.piles].slice(0, MATS * 2);
  planks.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, {
      uStage: { value: new Vector4(x0, z0, x1, z1) },
      uBeds: {
        value: Array.from({ length: MATS * 2 }, (_, i) => {
          const b = beds[i] ?? { x0: 900, z0: 900, x1: 901, z1: 901 };
          return new Vector4(b.x0, b.z0, b.x1, b.z1);
        }),
      },
      uDrift: { value: snow },
    });
    shader.fragmentShader = `uniform vec4 uStage;\nuniform vec4 uBeds[${MATS * 2}];\nuniform float uDrift;\n${shader.fragmentShader.replace(
      "#include <lights_physical_fragment>",
      /* glsl */ `{
  vec2 dp = vPlace.xz;
  vec4 dn = texture2D(uNoise, dp * 0.11);
  vec4 df = texture2D(uNoise, dp * 0.47 + 0.3);
  // Boards of slightly different ages.
  float board = texture2D(uNoise, vec2(floor(dp.x / 0.3) * 0.137, floor(dp.y / 2.7 + floor(dp.x / 0.3) * 0.37) * 0.211)).g;
  diffuseColor.rgb *= 0.72 + 0.62 * board;
  // Polished, and damp in places: the lanterns and the moon shine there.
  float damp = smoothstep(0.42, 0.68, dn.g * 0.8 + dn.r * 0.2);
  roughnessFactor = clamp(roughnessFactor * mix(0.66, 0.34, damp), 0.14, 1.0);
  diffuseColor.rgb *= 1.0 - 0.22 * damp;
  // Less light in the corners: along the mats, under the railings, at the edges.
  float shade = 1.0;
  for (int i = 0; i < ${MATS * 2}; i++) {
    vec2 q = max(uBeds[i].xy - dp, dp - uBeds[i].zw);
    float away = length(max(q, 0.0));
    shade *= 1.0 - 0.6 * exp(-away * 15.0);
  }
  float rim = min(min(dp.x - uStage.x, uStage.z - dp.x), dp.y - uStage.y);
  shade *= 0.55 + 0.45 * smoothstep(0.0, 0.3, rim);
  diffuseColor.rgb *= shade;
  // Winter: a little powder blown against the railings' feet (the deck itself is swept for the game).
  float drift = smoothstep(0.52, 0.2, rim + (df.g - 0.5) * 0.5 + (dn.r - 0.5) * 0.7) * uDrift;
  drift *= smoothstep(0.25, 0.6, df.b + drift * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.8, 0.9), drift);
  roughnessFactor = mix(roughnessFactor, 0.85, drift);
}
#include <lights_physical_fragment>`,
    )}`;
  };
  planks.customProgramCacheKey = () => "shrine-deck";
  surface(planks, o.night);
  const top = new PlaneGeometry(w, d);
  const uv = top.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d);
  const deck = new Mesh(top, planks);
  deck.rotateX(-Math.PI / 2);
  deck.position.set(cx, plan.deck, cz);
  deck.receiveShadow = true;

  // The edge: a cedar beam under the boards' ends, bound in bronze at the corners and along the way.
  const beam = 0.17;
  const y = plan.deck - 0.012 - beam / 2;
  works.box(PAINTS.woodDark, [w - 0.02, beam * 0.8, d - 0.02], [cx, y - 0.01, cz]);
  for (const [bw, bd, bx, bz] of [
    [w + 0.1, 0.07, cx, z0 - 0.015],
    [w + 0.1, 0.07, cx, z1 + 0.015],
    [0.07, d + 0.1, x0 - 0.015, cz],
    [0.07, d + 0.1, x1 + 0.015, cz],
  ] as const)
    works.box(PAINTS.wood, [bw, beam, bd], [bx, y + 0.012, bz]);
  const band = (x: number, z: number, size: [number, number]) => {
    works.box(PAINTS.bronze, [size[0], beam + 0.016, size[1]], [x, y + 0.012, z]);
  };
  for (const [x, z] of [
    [x0, z0],
    [x1, z0],
    [x0, z1],
    [x1, z1],
  ] as const) {
    band(x + (x === x0 ? 0.14 : -0.14), z + (z === z0 ? -0.015 : 0.015), [0.42, 0.086]);
    band(x + (x === x0 ? -0.015 : 0.015), z + (z === z0 ? 0.14 : -0.14), [0.086, 0.42]);
  }
  const bands = Math.round(w / 3.2);
  for (let i = 1; i < bands; i++) for (const z of [z0 - 0.015, z1 + 0.015]) band(x0 + (w * i) / bands, z, [0.1, 0.086]);

  // Pillars down to the seabed.
  for (const p of pillars(plan)) {
    const foot = plan.height(p.x, p.z) - 0.1;
    const h = plan.deck - 0.16 - foot;
    works.add(PAINTS.red, new CylinderGeometry(0.075, 0.085, h, 10), [p.x, foot + h / 2, p.z]);
  }

  // The railings: a rounded top rail past its posts, two thin ones, posts shod in black.
  const rail = swept(PAINTS.red);
  for (const [ax, az, bx, bz] of railRuns(plan)) {
    const dir = new Vector3(bx - ax, 0, bz - az).normalize();
    const from = new Vector3(ax, 0, az).addScaledVector(dir, -0.05);
    const to = new Vector3(bx, 0, bz).addScaledVector(dir, 0.05);
    const line = (h: number) =>
      [0, 0.25, 0.5, 0.75, 1].map((u) =>
        from
          .clone()
          .lerp(to, u)
          .setY(plan.deck + h),
      );
    // (Their snow is the ridge on the top one: the vermilion shows.)
    works.add(rail, tube(line(RAIL_H), 0.034, 8));
    works.add(rail, tube(line(RAIL_H * 0.62), 0.018, 6));
    works.add(rail, tube(line(RAIL_H * 0.27), 0.018, 6));
    if (snow) {
      const len = from.distanceTo(to);
      const mid = from.clone().lerp(to, 0.5);
      works.add(
        PAINTS.snow,
        snowRidge(len, 0.062, 0.045 * snow, 0, Math.round(ax * 7 + bz), 0.62),
        [mid.x, plan.deck + RAIL_H + 0.02, mid.z],
        [0, Math.atan2(-dir.z, dir.x), 0],
      );
    }
  }
  const ends = new Set(
    railRuns(plan).flatMap(([ax, az, bx, bz]) => [`${ax.toFixed(2)},${az.toFixed(2)}`, `${bx.toFixed(2)},${bz.toFixed(2)}`]),
  );
  railPosts(plan).forEach(([x, z], i) => {
    const end = ends.has(`${x.toFixed(2)},${z.toFixed(2)}`);
    const h = end ? RAIL_H + 0.09 : RAIL_H;
    const s = end ? 0.1 : 0.062;
    works.add(PAINTS.red, new BoxGeometry(s, h, s), [x, plan.deck + h / 2, z]);
    works.add(PAINTS.black, new BoxGeometry(s + 0.018, 0.05, s + 0.018), [x, plan.deck + 0.025, z]);
    if (end) {
      works.add(PAINTS.black, new BoxGeometry(s + 0.02, 0.03, s + 0.02), [x, plan.deck + h - 0.03, z]);
      works.add(PAINTS.gold, finial(), [x, plan.deck + h, z]);
      if (snow) works.add(PAINTS.snow, snowRidge(0.07, 0.07, 0.03, 0, i), [x, plan.deck + h + 0.125, z], [0, hash(i, 3) * 3, 0]);
    }
  });
  return {
    deck,
    dispose() {
      top.dispose();
      for (const t of [planks.map, planks.normalMap, planks.aoMap]) t?.dispose();
      planks.dispose();
    },
  };
}

/** A lantern's iron hook, from its post's top over the walkway. */
export function hook(works: Joinery, post: [number, number], to: Spot, deck: number): void {
  const a = new Vector3(post[0], deck + RAIL_H, post[1]);
  const b = new Vector3(to.x, deck + RAIL_H, to.z);
  const top = deck + HOOK.height + 0.27;
  works.add(
    PAINTS.iron,
    tube(
      [
        a,
        a.clone().setY(deck + RAIL_H + 0.18),
        a.clone().lerp(b, 0.3).setY(top),
        a
          .clone()
          .lerp(b, 0.8)
          .setY(top + 0.01),
        b.clone().setY(top - 0.05),
      ],
      0.012,
      5,
    ),
  );
}
