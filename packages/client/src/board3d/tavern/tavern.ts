/**
 * The tavern (PLAN-W, rebuilt in PLAN-AB): the battlefields on the great table of a tavern at night, its hall around it as
 * in a doll's house. Built in code, dressed with the arena's CC0 materials (`tools/arena-assets.json`, arena "tavern"); a
 * lazy chunk of its own.
 *
 * This module puts the parts together and runs their clock. Where things stand is the plan (`plan.ts`), in units of its
 * own: `group` scales them to the table. What they share is the room (`room.ts`): the hearth's light, the candles, the
 * moon through the high windows; the shadows of every flame are baked when the hall is built (`shadows.ts`).
 */
import { type BufferGeometry, Color, type DirectionalLight, Group, Mesh, type Object3D, Vector3 } from "three";
import { Joinery } from "../common/kit";
import { createNoise } from "../common/noise";
import { Retired } from "../common/retired";
import type { Diorama, DioramaContext, Places } from "../diorama";
import type { Quality } from "../quality";
import { Candles } from "./candles";
import { createDragon } from "./dragon";
import { createFire } from "./fire";
import { createFloor } from "./floor";
import { folkMaterial, folkMesh } from "./folk";
import { furnish } from "./hall";
import { createHearth } from "./hearth";
import { works as painted, sameGrain } from "./kit";
import { createMats } from "./mats";
import { MAGIC, moments, moved, Temper } from "./mood";
import { FLOOR, from, type TavernPlan, TOP, tavernPlan } from "./plan";
import { createRoom, dress, MOON_DIR } from "./room";
import { FlameShadows, type ShadowDetail } from "./shadows";
import { tavernImage } from "./smoke";
import { createTable } from "./table";
import { createDust, createPixie, createTrick, createVapors, type Trick } from "./wonders";

interface Detail extends ShadowDetail {
  /** The fire: its steps, its sparks. */
  steps: number;
  sparks: number;
  /** Grains of dust in the moonlight, sparks in the young mage's spell. */
  dust: number;
  spell: number;
}

const DETAIL: Record<Quality, Detail> = {
  high: { table: 56, floor: 44, fire: 16, flame: 6, steps: 34, sparks: 46, dust: 320, spell: 220 },
  medium: { table: 40, floor: 32, fire: 12, flame: 4, steps: 20, sparks: 26, dust: 140, spell: 120 },
  low: { table: 28, floor: 20, fire: 6, flame: 1, steps: 14, sparks: 14, dust: 60, spell: 60 },
};

/** The lights' strengths at rest: the moon, the room's even light from above, around, in what mirrors. */
const LIGHT = { moon: 4.2, above: 0.34, even: 0.1, mirror: 0.34, fire: 34 };

/** A part of the hall: what it draws, how it moves. */
interface Part {
  objects?: Object3D[];
  update?(time: number): void;
  dispose(): void;
}

/** The moon's shadow map over what the camera sees of the hall, no wider. */
function fitShadows(key: DirectionalLight, plan: TavernPlan): void {
  const cam = key.shadow.camera;
  key.updateMatrixWorld();
  key.target.updateMatrixWorld();
  cam.position.copy(key.position);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  const { table: t } = plan;
  const p = new Vector3();
  let [x, y] = [0, 0];
  let [near, far] = [Number.POSITIVE_INFINITY, 0];
  for (const px of [t.x0 - 1.5, t.x1 + 4])
    for (const pz of [t.z0 - 2, t.z1 + 0.5])
      for (const py of [FLOOR, 2]) {
        cam.worldToLocal(p.set(px, py, pz).multiplyScalar(plan.unit));
        x = Math.max(x, Math.abs(p.x));
        y = Math.max(y, Math.abs(p.y));
        near = Math.min(near, -p.z);
        far = Math.max(far, -p.z);
      }
  Object.assign(cam, { left: -x, right: x, top: y, bottom: -y, near: Math.max(0.5, near - 1), far: far + 1 });
  cam.updateProjectionMatrix();
}

export function createTavern(ctx: DioramaContext): Diorama {
  const group = new Group();
  const noise = createNoise();
  const { materials } = ctx.arena;
  const room = createRoom(noise, materials.table?.map ?? null, materials.stone?.map ?? null);
  const u = room.uniforms;
  const shadows = new FlameShadows(ctx.renderer, room);
  const paintwork = painted(room);
  const cheer = { value: 0 };
  const alive = folkMaterial(room, cheer);
  const eye = { value: new Vector3() };
  /** The moon's light in the smoke. */
  const moonlight = { value: new Vector3() };

  ctx.scene.background = new Color("#070403");
  ctx.scene.fog = null;
  ctx.scene.environmentIntensity = LIGHT.mirror;
  ctx.key.color.set("#9db9f2");
  ctx.key.intensity = LIGHT.moon;
  ctx.hemi.color.set("#8a6248");
  ctx.hemi.groundColor.set("#2a1509");
  ctx.hemi.intensity = LIGHT.above;
  const even = ctx.ambient.intensity;
  ctx.ambient.intensity = LIGHT.even;
  // The hearth is the room's own light: the scene's would cost its share on every pixel for nothing.
  ctx.fire.visible = false;

  moonlight.value.set(ctx.key.color.r, ctx.key.color.g, ctx.key.color.b).multiplyScalar(LIGHT.moon * 0.95);

  let quality = ctx.quality;
  let places: Places | null = null;
  let plan: TavernPlan | null = null;
  let parts: Part[] = [];
  const retired = new Retired();
  let breath: ((time: number) => void) | null = null;
  let trick: Trick | null = null;

  const clear = () => {
    group.clear();
    retired.add(parts);
    parts = [];
    room.lamps.clear();
    shadows.dispose();
    breath = null;
    trick = null;
  };

  const build = () => {
    if (!places) return;
    clear();
    sameGrain();
    plan = tavernPlan(places);
    const p = plan;
    const detail = DETAIL[quality];
    group.scale.setScalar(p.unit);
    group.updateMatrixWorld(true);
    u.uUnit.value = 1 / p.unit;
    u.uTable.value.set(p.table.x0, p.table.z0, p.table.x1, p.table.z1);
    u.uLevels.value.set(TOP, FLOOR);
    ctx.key.position.copy(MOON_DIR).multiplyScalar(30 * p.unit);
    fitShadows(ctx.key, p);

    const candles = new Candles(room);
    const fixtures = new Joinery();
    const chimney = new Joinery();
    const table = createTable({ plan: p, works: fixtures, material: materials.table, room });
    const mats = createMats({ plan: p, material: materials.leather, room });
    const floor = createFloor({ plan: p, material: materials.floor, room });
    const hearth = createHearth({ plan: p, works: chimney, room, candles, material: materials.stone });
    const hall = furnish(p, candles, ctx.season);
    const dragon = createDragon(room, p.dragon, 1.25);

    // The hearth's light, from over its flames: what the hall sees of them.
    const at = from(p.hearth, 0, 0.25);
    const out = from({ x: 0, z: 0, turn: p.hearth.turn }, 0, 1);
    u.uFireAt.value.set(at.x, 1.75, at.z);
    u.uFireOut.value.set(out.x, out.z);
    const part = (across: number, y: number) => {
      const q = from(p.hearth, across, 0.15);
      return { at: new Vector3(q.x, y, q.z), spread: 0.3 };
    };

    const solid = [fixtures.build(), chimney.build()];
    const casters: BufferGeometry[] = [solid[0] as BufferGeometry, dragon.geometry];
    const crowds: BufferGeometry[] = [];
    for (const { works, folk } of hall.areas) {
      if (!works.empty) {
        const geometry = works.build();
        solid.push(geometry);
        casters.push(geometry);
      }
      if (!folk.people) continue;
      const geometry = folk.build();
      crowds.push(geometry);
      casters.push(geometry);
    }
    u.uFixed.value = room.lamps.count;
    shadows.bake(p, detail, [part(-0.62, 1.1), part(0.62, 1.1), part(0, 1.75)], casters);

    const flames = candles.build();
    // What moves comes after the lamps whose shadows are baked.
    const pixie = createPixie(room, p);
    trick = createTrick(room, hall.trick, detail.spell);
    const vapors = createVapors(room, [
      ...hall.vents,
      { at: dragon.breath, size: 0.55, way: dragon.ahead.clone().multiplyScalar(0.42), breath: true },
    ]);
    const dust = detail.dust ? createDust(room, p, moonlight, detail.dust) : null;
    const fire = createFire({
      room,
      volume: noise.volume,
      at: hearth.foot,
      turn: p.hearth.turn,
      eye,
      steps: detail.steps,
      sparks: detail.sparks,
    });
    const built = solid.map((g) => {
      const m = new Mesh(g, paintwork);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    });

    // The fire's breath: slow swells, quick flickers; its three places in turn.
    const { lamps } = room;
    breath = (t) => {
      const n =
        0.4 * Math.sin(t * 2.3) + 0.3 * Math.sin(t * 5.7 + 1.3) + 0.2 * Math.sin(t * 11.3 + 0.4) + 0.1 * Math.sin(t * 17.9);
      const { log } = moments(t);
      const { flare } = temper.now;
      const strong = (0.86 + 0.14 * n) * (1 + 0.55 * flare + 0.3 * log);
      u.uFireColor.value.setRGB(1, 0.5 + 0.05 * n, 0.21 + 0.03 * n).multiplyScalar(LIGHT.fire * strong);
      const w = [0, 1, 2].map((i) => 1 + 0.55 * Math.sin(t * (3.1 + i * 1.3) + i * 2.1) * Math.sin(t * (1.7 + i * 0.6) + i));
      const sum = (w[0] as number) + (w[1] as number) + (w[2] as number);
      u.uFireNow.value.set((w[0] as number) / sum, (w[1] as number) / sum, (w[2] as number) / sum);
      lamps.shine(hearth.glow, strong);
      fire.update(t, 1 + 0.45 * flare + 0.3 * log);
    };

    parts = [
      { objects: [table.mesh], dispose: table.dispose },
      { objects: mats.meshes, dispose: mats.dispose },
      { objects: [floor.mesh], dispose: floor.dispose },
      { objects: [hearth.mesh], dispose: hearth.dispose },
      {
        objects: built,
        dispose() {
          for (const g of solid) g.dispose();
        },
      },
      {
        objects: crowds.map((g) => folkMesh(g, alive)),
        dispose() {
          for (const g of crowds) g.dispose();
        },
      },
      { objects: [vapors.mesh], dispose: vapors.dispose },
      { objects: [pixie.mesh], update: pixie.update, dispose: pixie.dispose },
      { objects: [trick.mesh], update: trick.update, dispose: trick.dispose },
      ...(dust ? [{ objects: [dust.mesh], dispose: dust.dispose }] : []),
      { objects: [dragon.mesh], update: (t) => dragon.update(t, temper.now.awake), dispose: dragon.dispose },
      { objects: fire.meshes, dispose: fire.dispose },
      {
        objects: [flames.mesh],
        update: (t) => flames.update(t, Math.min(1, moments(t).draught + temper.now.stir)),
        dispose: flames.dispose,
      },
    ];
    for (const o of parts.flatMap((x) => x.objects ?? [])) group.add(o);
    step(clock);
  };

  const temper = new Temper();
  let clock = 0;
  // Development: `?shrineTime=` pins the diorama's clock (a screenshot of a given moment).
  const pinned = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get("shrineTime") ?? Number.NaN) : Number.NaN;
  const step = (now: number) => {
    if (!plan) return;
    const time = Number.isNaN(pinned) ? now : pinned;
    u.uTime.value = time;
    // The camera moves when the window changes size.
    eye.value.copy(ctx.camera.position).divideScalar(plan.unit);
    cheer.value = temper.now.cheer;
    if (trick) trick.burst = temper.now.burst;
    breath?.(time);
    for (const p of parts) p.update?.(time);
    room.lamps.chart(eye.value, FLOOR);
  };

  return {
    group,
    fireLit: false,
    ownMats: true,
    layout(at: Places) {
      places = at;
      build();
    },
    post(samples: number) {
      return tavernImage(ctx.renderer, ctx.scene, ctx.camera, room, noise.volume, moonlight, quality, samples);
    },
    dressCard(material) {
      dress(material, room, { plane: "table", lamps: 0.5, shade: 0.3, fire: 0.6, cast: 0.6, own: 0.3 });
    },
    update(dt: number, time: number) {
      clock = time;
      retired.step();
      temper.step(dt);
      step(time);
    },
    react(fx) {
      temper.feel(moved(fx));
      if (!trick || (fx.kind !== "rune" && fx.kind !== "spawn")) return;
      // The magic's own color; of several, one in the middle.
      const colors = fx.colors?.length ? fx.colors : ["C"];
      trick.color.setRGB(0, 0, 0);
      for (const c of colors) trick.color.add(new Color(MAGIC[c] ?? MAGIC.C).multiplyScalar(1 / colors.length));
    },
    setQuality(q: Quality) {
      if (q === quality) return;
      quality = q;
      build();
    },
    dispose() {
      clear();
      retired.dispose();
      paintwork.dispose();
      alive.dispose();
      room.dispose();
      noise.dispose();
      ctx.ambient.intensity = even;
      ctx.fire.visible = true;
    },
  };
}
