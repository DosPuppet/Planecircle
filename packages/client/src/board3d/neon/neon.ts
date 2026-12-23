/**
 * The neon city (PLAN-Y, rebuilt in PLAN-AA): the battlefields on a rooftop pad over a megacity at night, in the rain,
 * always moving. Built in code, dressed with the arena's CC0 materials (`tools/arena-assets.json`, arena "neon"); a lazy
 * chunk of its own.
 *
 * This module puts the parts together and runs their clock. Where things stand is the plan (`plan.ts`), in units of its
 * own: `group` scales them to the table. What they share is the air (`air.ts`): the lamps, the baked light of the city
 * (`glow.ts`), the searchlights, the dice. Under the table, the wet deck (`deck.ts`) and the black glass (`panels.ts`)
 * mirror the towers. High and Medium march the smog after the scene (`smog.ts`); in Low, each material fades in it.
 *
 * Two of the scene's own lights serve here, with their shadows: the great screen over the far right corner (`key`), of the
 * color of its ad, and the pad's magenta sign (`fire`).
 */
import { Color, Group, type Light, Mesh, type Object3D, Vector3, Vector4 } from "three";
import { Joinery } from "../common/kit";
import { createNoise, hash } from "../common/noise";
import { Retired } from "../common/retired";
import type { Diorama, DioramaContext, Places } from "../diorama";
import { planarReflection, REFLECT, reflected } from "../planar";
import type { Quality } from "../quality";
import { adAtlas } from "./ads";
import { createAir, NEON } from "./air";
import { openBar } from "./bar";
import { createDeck } from "./deck";
import { furnish, type Vent } from "./districts";
import { cityGeometry, cityMaterial, type Faces } from "./facades";
import { createHolograms } from "./holograms";
import { createPanels } from "./panels";
import { type NeonPlan, neonPlan } from "./plan";
import { createRooftop, PAD_SIGNS } from "./rooftop";
import { createScreens, type Screens } from "./screens";
import { createSheen } from "./sheen";
import { hangSigns } from "./signs";
import { cityImage, HAZE_GLSL } from "./smog";
import { surface } from "./surface";
import { createTraffic } from "./traffic";
import { Tubes } from "./tubes";
import { createWeather } from "./weather";
import { cityworks } from "./works";

interface Detail {
  /** The mirror: its size, the frames between two pictures, the deck's samples of it. */
  mirror: number;
  every: number;
  taps: number;
  /** Flying cars (a share), drops, splashes, puffs of steam to a vent. */
  cars: number;
  rain: number;
  splashes: number;
  puffs: number;
}

const DETAIL: Record<Quality, Detail> = {
  high: { mirror: 0.5, every: 1, taps: 5, cars: 1, rain: 1500, splashes: 240, puffs: 9 },
  medium: { mirror: 0.3, every: 2, taps: 4, cars: 0.7, rain: 800, splashes: 120, puffs: 6 },
  low: { mirror: 0.3, every: 2, taps: 3, cars: 0.6, rain: 360, splashes: 60, puffs: 4 },
};

/** A part of the scenery: what it draws, how it moves. */
interface Part {
  objects?: Object3D[];
  update?(time: number): void;
  dispose(): void;
}

export function createNeon(ctx: DioramaContext): Diorama {
  const group = new Group();
  const noise = createNoise();
  const air = createAir(noise);
  const sheen = createSheen();
  const atlas = adAtlas(ctx.renderer.capabilities.getMaxAnisotropy());
  const u = air.uniforms;
  const eye = { value: new Vector3() };
  const train = { uTrain: { value: new Vector4(0, 0, 0, 0) }, uTrainColor: { value: new Color(0, 0, 0) } };

  ctx.scene.background = new Color("#05060c");
  ctx.scene.fog = null;
  // The fixed part of the light kept low: what moves (the screen, the signs, the train) shows on the cards.
  ctx.scene.environmentIntensity = 0.25;
  ctx.key.intensity = 0.72;
  ctx.hemi.color.set("#5560a8");
  ctx.hemi.groundColor.set("#140a1e");
  ctx.hemi.intensity = 0.26;
  ctx.fire.color.set(PAD_SIGNS.left.color);
  ctx.fire.decay = 1.7;
  ctx.fire.distance = 0;
  ctx.scene.traverse((o) => {
    if ((o as Light).isLight) o.layers.enable(REFLECT);
  });

  let quality = ctx.quality;
  let places: Places | null = null;
  let plan: NeonPlan | null = null;
  let parts: Part[] = [];
  const retired = new Retired();
  let screens: Screens | null = null;
  let frame = 0;
  let mirrorDue = true;

  const clear = () => {
    group.clear();
    retired.add(parts);
    parts = [];
    screens = null;
    air.lamps.clear();
  };

  const build = () => {
    if (!places) return;
    clear();
    plan = neonPlan(places);
    const p = plan;
    const { roof } = p;
    const detail = DETAIL[quality];
    const low = quality === "low";
    const haze = low ? HAZE_GLSL : undefined;
    group.scale.setScalar(p.unit);
    group.updateMatrixWorld(true);
    u.uUnit.value = 1 / p.unit;
    sheen.lay(p);
    ctx.key.position.set(roof.x1 + 4, 9, roof.z0 - 5).multiplyScalar(p.unit);
    ctx.fire.position.set(roof.x0 + PAD_SIGNS.left.at, 0.62, roof.z0 + 0.62).multiplyScalar(p.unit);
    ctx.fire.intensity = 5 * p.unit ** ctx.fire.decay;

    // The streets' light: the colors of their shops, block by block, over an amber haze.
    const c = new Color();
    air.glow.lay(
      p,
      (x, z) => {
        const k = hash(Math.floor(x / 7), Math.floor(z / 7), 1);
        c.set(NEON[Math.floor(k * NEON.length)] as string).multiplyScalar(1.1);
        return c.add(new Color("#ff8a3c").multiplyScalar(1.3)).add(new Color(x < 0 ? "#0a6a90" : "#90107a").multiplyScalar(0.5));
      },
      6,
    );

    // What the city is made of: each part adds its frames to the works, its tubes to the signs, its light to the air.
    const works = new Joinery();
    const tubes = new Tubes();
    const vents: Vent[] = [];
    const floors: ((f: Faces) => void)[] = [];
    const faces = (add: (f: Faces) => void) => {
      floors.push(add);
    };
    const boards = hangSigns({ plan: p, air, works, tubes });
    furnish({ plan: p, works, air, tubes, vents, faces });
    const bar = openBar({ plan: p, works, air, tubes, faces });
    screens = createScreens({ displays: p.displays, boards, works, air, atlas, eye, haze: low });
    const top = createRooftop({ plan: p, air, sheen, train, tubes, vents });
    const right = PAD_SIGNS.right;
    air.lamps.add({
      at: { x: roof.x1 - right.at, y: 0.62, z: roof.z0 + 0.62 },
      color: right.color,
      power: 3.6,
      reach: 6,
      glow: 0.5,
    });
    const beacons = top.beacons.map((at) => air.lamps.add({ at, color: "#ff2020", power: 1, reach: 2.4, glow: 0.35 }));
    const holograms = createHolograms({ plan: p, air, pool: bar.pool, lamps: !low });
    const traffic = createTraffic({ plan: p, air, eye, train, screens, amount: detail.cars, lamps: !low, haze });
    const weather = createWeather({ plan: p, air, vents, rain: detail.rain, splashes: detail.splashes, puffs: detail.puffs });
    air.glow.bake();

    const geometry = cityGeometry(p, (f) => {
      for (const add of floors) add(f);
    });
    const material = cityMaterial(air, eye, { rooms: !low, lamps: !low, haze });
    const city = new Mesh(geometry, material);
    city.renderOrder = 4;
    const twin = new Mesh(geometry, cityMaterial(air, eye, { rooms: false, lamps: false, haze: HAZE_GLSL }));
    twin.layers.set(REFLECT);
    const frames = new Mesh(works.build(), cityworks(air, eye, { lamps: !low, haze }));
    frames.renderOrder = 2;
    const signs = tubes.build(air);
    const deck = createDeck({ plan: p, materials: ctx.arena.materials, air, sheen, train });
    const panels = createPanels({ plan: p, air, sheen, train });
    const mirror = planarReflection(deck.trigger, () => p.deck * p.unit, {
      bare: true,
      soft: true,
      due() {
        const due = mirrorDue;
        mirrorDue = false;
        return due;
      },
    });
    mirror.set(true, detail.mirror);
    deck.setMirror(detail.taps);
    sheen.uniforms.uReflect.value = mirror.texture;
    sheen.uniforms.uReflectMatrix.value = mirror.matrix;
    mirrorDue = true;
    for (const o of [frames, signs.mesh, screens.mesh, holograms.mesh, ...traffic.mirrored]) reflected(o);
    for (const o of traffic.unseen) o.traverse((x) => x.layers.set(REFLECT));

    parts = [
      { objects: [deck.trigger, deck.mesh], dispose: deck.dispose },
      {
        objects: [city, twin],
        dispose() {
          geometry.dispose();
          material.dispose();
          twin.material.dispose();
        },
      },
      {
        objects: [frames],
        dispose() {
          frames.geometry.dispose();
          frames.material.dispose();
        },
      },
      { objects: [signs.mesh], dispose: signs.dispose },
      { objects: [screens.mesh], update: screens.update, dispose: screens.dispose },
      { objects: [panels.mesh], dispose: panels.dispose },
      {
        objects: [top.mesh, ...top.fans],
        update(time) {
          top.update(time);
          beacons.forEach((lamp, i) => {
            air.lamps.shine(lamp, 0.15 + 1.6 * Math.max(0, Math.sin(time * 2.5 + i * 1.7)) ** 6);
          });
        },
        dispose: top.dispose,
      },
      { objects: [holograms.mesh], update: holograms.update, dispose: holograms.dispose },
      { objects: [...traffic.objects, ...traffic.unseen], update: traffic.update, dispose: traffic.dispose },
      { objects: weather.objects, dispose: weather.dispose },
      { dispose: () => mirror.dispose() },
    ];
    for (const o of parts.flatMap((part) => part.objects ?? [])) group.add(o);
    step(clock);
  };

  let clock = 0;
  const white = new Color("#dfe8ff");
  // Development: `?shrineTime=` pins the diorama's clock (a screenshot of a given moment).
  const pinned = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get("shrineTime") ?? Number.NaN) : Number.NaN;
  const step = (now: number) => {
    if (!plan) return;
    const time = Number.isNaN(pinned) ? now : pinned;
    u.uTime.value = time;
    // The camera moves when the window changes size.
    eye.value.copy(ctx.camera.position).divideScalar(plan.unit);
    for (const p of parts) p.update?.(time);
    // The great screen over the corner: its ad's color, on the table.
    if (screens) ctx.key.color.copy(screens.shed(1)).lerp(white, 0.58);
    air.lamps.chart(eye.value, 0);
    const { every } = DETAIL[quality];
    frame++;
    if (frame % every === 0) mirrorDue = true;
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
      surface(material, air, sheen, train, { lamps: 0.5, lines: 0.5, own: 0.08 });
    },
    post(samples: number) {
      return cityImage(ctx.renderer, ctx.scene, ctx.camera, air, noise.volume, quality, samples);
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
      atlas.texture.dispose();
      air.dispose();
      sheen.dispose();
      noise.dispose();
    },
  };
}
