/**
 * The shrine (PLAN-X, rebuilt in PLAN-Z): a hinoki stage over a tidal bay at night, the battlefields on it; built in
 * code, dressed with the arena's CC0 materials and models (`tools/arena-assets.json`, arena "shrine"). Loaded in a chunk
 * of its own when this arena is chosen.
 *
 * This module puts the parts together and runs their clock. What they share is the night (`night.ts`): the moonlight
 * through the clouds and the boughs, the lamps (`lamps.ts`: every lantern, spirit and window, listed per cell of the
 * ground), the noise (`noise.ts`: textures, never a hash in a shader), all read by one patch of the standard materials
 * (`surface.ts`). Where things stand is the plan (`plan.ts`), in units of its own: `group` scales them to the table.
 * What is painted is gathered in one mesh (`kit.ts`, `Joinery`). High and Medium draw their mist, their shade and their
 * glow after the scene (`haze.ts`); Low has two sheets of mist and halos of its own (`mist.ts`).
 */
import { Color, type DirectionalLight, Group, type Light, Matrix4, Mesh, type Object3D, Vector3, Vector4 } from "three";
import { Joinery } from "../common/kit";
import { candle } from "../common/lamps";
import { createNoise } from "../common/noise";
import { Retired } from "../common/retired";
import type { Diorama, DioramaContext, Places } from "../diorama";
import { REFLECT, reflected } from "../planar";
import type { Quality } from "../quality";
import { boughsTexture } from "./boughs";
import { bridge, pagoda, TORII, torii } from "./buildings";
import { createFall } from "./fall";
import { createKagaribi } from "./fire";
import { createFireworks, flashSky } from "./fireworks";
import { floatingFor } from "./floating";
import { createGround } from "./ground";
import { type HazeLook, type HazePlace, shrineImage } from "./haze";
import { lacquerwork } from "./kit";
import { createLanterns } from "./lanterns";
import { createLife } from "./life";
import { createMist } from "./mist";
import { createNight, MOON_DIR } from "./night";
import { type ShrinePlan, shrinePlan } from "./plan";
import { SEASONS } from "./season";
import { moonlight, skyEnvironment } from "./sky";
import { createStage, pillars } from "./stage";
import { surface } from "./surface";
import { createMats } from "./tatami";
import { createVegetation } from "./trees";
import { createWater, DEEP, type Post } from "./water";
import { createYokai } from "./yokai";

/** The lights' strengths at rest: the moon, the sky's fill, the even light, the baked sky's reflections. */
const LIGHT = { moon: 2.9, sky: 0.62, even: 0.05, mirror: 0.55 };

/**
 * What each quality draws: the land's grid (cells per unit), the floating lanterns, the mirror's size against the
 * picture's (0: none), the shares of the plants and of the life, what falls from the sky, the fire's embers.
 */
const DETAIL: Record<
  Quality,
  { land: number; floating: number; mirror: number; plants: number; falling: number; embers: number; life: number }
> = {
  high: { land: 9, floating: 14, mirror: 0.5, plants: 1, falling: 620, embers: 60, life: 1 },
  medium: { land: 6, floating: 10, mirror: 0, plants: 0.8, falling: 320, embers: 36, life: 0.7 },
  low: { land: 4, floating: 6, mirror: 0, plants: 0.5, falling: 150, embers: 14, life: 0.45 },
};

const up = new Vector3(0, 1, 0);

/** A part of the scenery: what it draws, how it moves. */
interface Part {
  object?: Object3D;
  update?(time: number, waterY: number): void;
  dispose(): void;
}

/** The moon's shadow map over what the camera sees of the place, no wider (its texels go to the railings' thin shadows). */
function fitShadows(key: DirectionalLight, plan: ShrinePlan): void {
  const cam = key.shadow.camera;
  key.updateMatrixWorld();
  key.target.updateMatrixWorld();
  cam.position.copy(key.position);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  const { stage, level } = plan;
  const p = new Vector3();
  let [x, y] = [0, 0];
  let [near, far] = [Number.POSITIVE_INFINITY, 0];
  for (const px of [stage.x0 - 5, stage.x1 + 4])
    for (const pz of [stage.z0 - 3, stage.z1 + 1])
      for (const py of [level, 3]) {
        cam.worldToLocal(p.set(px, py, pz).multiplyScalar(plan.unit));
        x = Math.max(x, Math.abs(p.x));
        y = Math.max(y, Math.abs(p.y));
        near = Math.min(near, -p.z);
        far = Math.max(far, -p.z);
      }
  Object.assign(cam, { left: -x, right: x, top: y, bottom: -y, near: Math.max(0.5, near - 1), far: far + 1 });
  cam.updateProjectionMatrix();
}

export function createShrine(ctx: DioramaContext): Diorama {
  const look = SEASONS[ctx.season];
  const group = new Group();
  const noise = createNoise();
  const boughs = boughsTexture(ctx.season);
  const night = createNight(noise, boughs);
  const u = night.uniforms;

  ctx.scene.background = new Color("#040a14");
  ctx.scene.fog = null;
  ctx.key.color.set("#bccdf3");
  ctx.key.intensity = LIGHT.moon;
  ctx.hemi.color.set("#3d5f9a");
  ctx.hemi.groundColor.set("#0a0c12");
  ctx.hemi.intensity = LIGHT.sky;
  const even = ctx.ambient.intensity;
  ctx.ambient.intensity = LIGHT.even;
  const sky = skyEnvironment(ctx.renderer, night);
  ctx.scene.environment = sky.texture;
  ctx.scene.environmentIntensity = LIGHT.mirror;
  // The scene's lights light the reflection too (the same lights: no shader compiled for it).
  ctx.scene.traverse((o) => {
    if ((o as Light).isLight) o.layers.enable(REFLECT);
  });

  /** The moonlight and the sky's light as the water and the mist take them. */
  const moon = new Vector3();
  const air = new Vector3();
  const shine = { value: 1 };
  const flame = { value: 1 };
  const lacquer = lacquerwork(night, { snow: look.snow, flame });
  const floating = floatingFor(ctx.season);
  // The sky's light at rest (the fireworks' flashes go over it).
  const skyRest = { color: ctx.hemi.color.clone(), intensity: LIGHT.sky };

  let quality = ctx.quality;
  let places: Places | null = null;
  let plan: ShrinePlan | null = null;
  let parts: Part[] = [];
  const retired = new Retired();
  const haze: HazePlace = { stage: new Vector4(), deck: 0 };
  const hazeLook: HazeLook = { moon: new Vector3(), sky: new Vector3(), fire: new Vector3(), bank: 2.2, veil: 0.2, glow: 0.035 };

  const clear = () => {
    group.clear();
    retired.add(parts);
    parts = [];
    night.lamps.clear();
  };

  const build = () => {
    if (!places) return;
    clear();
    plan = shrinePlan(places);
    const p = plan;
    const detail = DETAIL[quality];
    group.scale.setScalar(p.unit);
    group.updateMatrixWorld(true);
    u.uUnit.value = 1 / p.unit;
    ctx.key.position.copy(MOON_DIR).multiplyScalar(30 * p.unit);
    fitShadows(ctx.key, p);
    haze.stage.set(p.stage.x0, p.stage.z0, p.stage.x1, p.stage.z1);
    haze.deck = p.deck;
    const materials = ctx.arena.materials;
    const works = new Joinery();
    const m = new Matrix4();

    const stage = createStage({ plan: p, works, materials, night, snow: look.snow });
    const mats = createMats({ plan: p, works, night });
    const ground = createGround({ plan: p, materials, models: ctx.arena.models, night, snow: look.snow, detail: detail.land });

    // The pagoda on its island, its lit stories on the roofs below.
    const tower = new Joinery();
    const base = p.height(p.pagoda.x, p.pagoda.z) - 0.04;
    const { lights } = pagoda(tower, look.snow);
    const { turn, size } = p.pagoda;
    works.take(
      tower,
      m
        .makeRotationY(turn)
        .scale(new Vector3(size, size, size))
        .setPosition(p.pagoda.x, base, p.pagoda.z),
    );
    const windows = lights.map(([x, y, z]) => {
      const at = new Vector3(x, y, z).applyAxisAngle(up, turn).multiplyScalar(size);
      return night.lamps.add({
        at: { x: p.pagoda.x + at.x, y: base + at.y, z: p.pagoda.z + at.z },
        color: "#ffa04e",
        power: 0.4,
        reach: 1.7,
        glow: 0.5,
      });
    });
    // The torii in the bay.
    const gate = new Joinery();
    const bed = p.height(p.torii.x, p.torii.z);
    const tall = p.torii.size;
    torii(gate, (p.level - bed) / tall, look.snow);
    works.take(
      gate,
      m
        .makeRotationY(p.torii.turn)
        .scale(new Vector3(tall, tall, tall))
        .setPosition(p.torii.x, bed, p.torii.z),
    );
    bridge(
      works,
      new Vector3(p.stage.x1 - 0.1, p.deck, p.bridge.z),
      new Vector3(p.bridge.x, p.height(p.bridge.x, p.bridge.z) + 0.02, p.bridge.z),
      p.level - 0.9,
      look.snow,
    );
    const kagaribi = createKagaribi({ plan: p, works, night, fire: ctx.fire, embers: detail.embers });
    const lanterns = createLanterns({ plan: p, works, lacquer, night, snow: look.snow, floating: detail.floating });

    const built = new Mesh(works.build(), lacquer);
    built.castShadow = true;
    built.receiveShadow = true;

    // What stands in the water: rings spread around it.
    const posts: Post[] = [
      ...pillars(p).map((s) => ({ ...s, r: 0.085 })),
      ...ground.stones,
      ...[-1, 1].flatMap((side) =>
        [-0.52, 0, 0.52].map((z) => {
          const at = new Vector3((side * TORII.span) / 2, 0, z).applyAxisAngle(up, p.torii.turn).multiplyScalar(tall);
          return { x: p.torii.x + at.x, z: p.torii.z + at.z, r: z ? 0.08 : 0.15 };
        }),
      ),
      { ...p.fire, r: 0.34 },
    ];
    const water = createWater({ plan: p, night, posts, floating, moon, sky: air, shine });
    water.setMirror(detail.mirror);
    const plants = createVegetation({ plan: p, materials, night, look, amount: detail.plants });
    const life = createLife({
      plan: p,
      season: ctx.season,
      camera: ctx.camera,
      lights: lanterns.lights,
      amount: detail.life,
      deep: new Color(DEEP),
      night,
    });
    const yokai = createYokai({ plan: p, camera: ctx.camera, night });
    const fireworks = createFireworks({ plan: p, camera: ctx.camera, amount: detail.life, night });
    for (const o of [built, ground.group, lanterns.group, plants.group, yokai.group, kagaribi.group, fireworks.mesh])
      reflected(o);
    const still: Part[] = [];
    if (look.falling && detail.falling) {
      const count = Math.round(detail.falling * look.falling.share);
      const fall = createFall({ plan: p, look: look.falling, count, night, moon, sky: air });
      still.push({ object: fall.mesh, dispose: fall.dispose });
    }
    if (quality === "low") {
      const mist = createMist({ plan: p, night, moon, sky: air });
      still.push({ object: mist.group, dispose: mist.dispose });
    }
    const deck: Part = { object: stage.deck, dispose: stage.dispose };
    group.add(...mats.meshes);
    parts = [
      deck,
      mats,
      { object: ground.group, dispose: ground.dispose },
      { object: plants.group, dispose: plants.dispose },
      { object: built, dispose: () => built.geometry.dispose() },
      { object: water.mesh, update: water.update, dispose: water.dispose },
      { object: lanterns.group, update: lanterns.update, dispose: lanterns.dispose },
      { object: kagaribi.group, update: kagaribi.update, dispose: kagaribi.dispose },
      { object: life.group, update: life.update, dispose: life.dispose },
      { object: yokai.group, update: yokai.update, dispose: yokai.dispose },
      {
        object: fireworks.mesh,
        update(t, waterY) {
          const { flash, color } = fireworks.update(t, waterY);
          flashSky(ctx.hemi, skyRest, flash, color);
        },
        dispose: fireworks.dispose,
      },
      ...still,
      {
        update(t) {
          flame.value = 0.92 + 0.08 * candle(t * 0.6, 3);
          windows.forEach((w, i) => {
            night.lamps.shine(w, candle(t * 0.8, i * 2.2));
          });
        },
        dispose() {},
      },
    ];
    for (const part of parts) if (part.object) group.add(part.object);
    tide = water;
    step(clock);
  };

  let tide: { readonly tide: number } | null = null;
  const viewer = new Vector3();
  let clock = 0;
  // Development: `?shrineTime=` pins the diorama's clock (screenshots of a given moment: a crossing, a procession).
  const pinned = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get("shrineTime") ?? Number.NaN) : Number.NaN;
  const step = (now: number) => {
    if (!plan || !tide) return;
    const time = Number.isNaN(pinned) ? now : pinned;
    u.uTime.value = time;
    const bright = moonlight(time);
    shine.value = bright;
    ctx.key.intensity = LIGHT.moon * bright;
    skyRest.intensity = LIGHT.sky * (0.75 + 0.25 * bright);
    const c = ctx.key.color;
    moon.set(c.r, c.g, c.b).multiplyScalar(LIGHT.moon * bright);
    air.set(skyRest.color.r, skyRest.color.g, skyRest.color.b).multiplyScalar(skyRest.intensity);
    hazeLook.moon.copy(moon).multiplyScalar(0.11);
    hazeLook.sky.copy(air).multiplyScalar(0.3);
    for (const p of parts) p.update?.(time, u.uWaterY.value);
    const f = ctx.fire.color;
    hazeLook.fire.set(f.r, f.g, f.b).multiplyScalar((ctx.fire.intensity / plan.unit ** ctx.fire.decay) * 0.02);
    u.uWaterY.value = plan.level + tide.tide;
    // Where the lamps are now, listed for the shaders.
    night.lamps.chart(viewer.copy(ctx.camera.position).divideScalar(plan.unit), u.uWaterY.value);
  };

  return {
    group,
    fireLit: true,
    ownMats: true,
    layout(at: Places) {
      places = at;
      build();
    },
    dressCard(material) {
      // As bright as on a plain table: the clouds and the boughs only play over them.
      surface(material, night, { lamps: 0.55, shade: 0.4, own: 0.4 });
    },
    post(samples: number) {
      return shrineImage(
        ctx.renderer,
        ctx.scene,
        ctx.camera,
        night,
        noise.volume,
        hazeLook,
        haze,
        { key: ctx.key, fire: ctx.fire },
        quality,
        samples,
      );
    },
    update(_dt: number, time: number) {
      clock = time;
      retired.step();
      step(time);
    },
    setQuality(q: Quality) {
      if (q === quality) return;
      quality = q;
      build();
    },
    dispose() {
      clear();
      retired.dispose();
      lacquer.dispose();
      sky.dispose();
      night.lamps.dispose();
      noise.dispose();
      boughs.dispose();
      floating.map.dispose();
      ctx.ambient.intensity = even;
    },
  };
}
