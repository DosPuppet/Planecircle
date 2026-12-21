/**
 * The shrine's yokai (PLAN-X X4). The user's rule: walking ones may go on the stage but never on the mats; flying ones
 * may cross the whole battlefield, but rarely and briefly, so the cards stay readable.
 * - Hitodama: pale blue spirit flames wandering over the water (by the torii, the far bay, the island), their light on
 *   the waves and the snow; once every `CROSS_EVERY` seconds one of them rises over the battlefield and comes back, in
 *   `CROSS_FOR`.
 * - Kitsune-bi: a procession of fox fires along the headland's shore, fading in, passing, fading out.
 * - Chōchin-obake: the one-eyed lantern ghost, its tongue out, hopping along the walkway's middle (never the mats),
 *   stopping to look around, its light with it.
 * - Kodama: small white tree spirits by the trees, rattling their heads now and then.
 */
import {
  BoxGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type PerspectiveCamera,
  SphereGeometry,
  Vector2,
  Vector3,
} from "three";
import { type FlameColors, flameCard, spiritMaterial } from "./fire";
import type { Night } from "./night";
import { loop } from "./paths";
import { noise, type ShrinePlan, WALK } from "./plan";
import { surface } from "./surface";

/** A hitodama crosses the battlefield once every this many seconds, for this long. */
export const CROSS_EVERY = 80;
export const CROSS_FOR = 9;
/** A procession of fox fires every this many seconds, for this long. */
const FOXES_EVERY = 50;
const FOXES_FOR = 24;

const SPIRIT: FlameColors = ["#1f5fff", "#64b8ff", "#e4f6ff"];
const FOX: FlameColors = ["#ff3d12", "#ff8a35", "#ffe0a8"];

const smooth = (x: number) => x * x * (3 - 2 * x);

/** Where the hopping lantern is at a time: hops along the walkway, a pause to look around after every eight. */
export function obakeAt(t: number, length: number): { s: number; hop: number; pause: boolean } {
  const HOP = 0.5;
  const STEP = 0.22;
  const HOPS = 8;
  const PAUSE = 2.5;
  const cycle = HOPS * HOP + PAUSE;
  const n = Math.floor(t / cycle);
  const within = t - n * cycle;
  const base = n * HOPS * STEP;
  if (within >= HOPS * HOP) return { s: (base + HOPS * STEP) % length, hop: 0, pause: true };
  const k = Math.floor(within / HOP);
  const f = (within - k * HOP) / HOP;
  return { s: (base + k * STEP + smooth(f) * STEP) % length, hop: Math.sin(Math.PI * f), pause: false };
}

export interface Yokai {
  group: Group;
  update(time: number, waterY: number): void;
  dispose(): void;
}

export function createYokai(o: { plan: ShrinePlan; camera: PerspectiveCamera; night: Night }): Yokai {
  const { plan, camera, night } = o;
  const group = new Group();
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x);
    return x;
  };
  const cx = (plan.stage.x0 + plan.stage.x1) / 2;
  const cz = (plan.stage.z0 + plan.stage.z1) / 2;
  const card = own(flameCard());
  /** A spirit `size` high with its tail; `move` leans its tail behind it. */
  const spirit = (seed: number, colors: FlameColors, size: number) => {
    const material = own(spiritMaterial(night, seed, colors));
    const mesh = new Mesh(card, material);
    mesh.scale.set(size * 0.62, size, 1);
    mesh.renderOrder = 5;
    mesh.frustumCulled = false;
    group.add(mesh);
    const lean = material.uniforms.uLean as { value: number };
    let last = Number.NaN;
    let clock = 0;
    return {
      mesh,
      glow: material.uniforms.uGlow as { value: number },
      move(at: Vector3, t: number) {
        const dt = t - clock;
        // Its speed across the screen, smoothed; a jump in time (a pinned clock) leaves it upright.
        if (dt > 0 && dt < 0.5 && !Number.isNaN(last)) {
          const blown = Math.max(-0.3, Math.min(0.3, (-(at.x - last) / dt) * 0.22));
          lean.value += (blown - lean.value) * Math.min(1, dt * 3);
        }
        last = at.x;
        clock = t;
        mesh.position.copy(at);
      },
    };
  };

  // Hitodama, each about its home.
  const { islets, island } = plan.mounds;
  const homes = [
    { x: plan.torii.x + 0.1, z: plan.torii.z + 0.2, r: 0.9 },
    { x: plan.stage.x0 + 2.6, z: plan.stage.z0 - 1.5, r: 1.2 },
    { x: (islets[0]?.x ?? 0) - 1.9, z: plan.stage.z0 - 1.6, r: 1.1 },
    { x: plan.stage.x1 + 1.3, z: island.z + island.rz + 2.3, r: 0.75 },
  ];
  const wisps = homes.map((home, i) => ({
    home,
    phase: i * 2.3,
    flame: spirit(0.13 + i * 0.21, SPIRIT, 1.05),
    lamp: night.lamps.add({ at: { x: 0, y: 0, z: 0 }, color: "#4d9dff", power: 1.1, reach: 3, glow: 1.15 }),
    at: new Vector3(),
  }));

  // Kitsune-bi: along the headland's shore, from the near side towards the torii.
  const { headland } = plan.mounds;
  const shore = (u: number, out: Vector3) => {
    const a = 1.15 - 2.5 * u;
    const x = headland.x + Math.cos(a) * (headland.rx + 0.35);
    const z = headland.z + Math.sin(a) * (headland.rz + 0.35);
    return out.set(x, Math.max(plan.level, plan.height(x, z)) + 0.28, z);
  };
  const foxes = Array.from({ length: 7 }, (_, i) => ({
    flame: spirit(0.07 + i * 0.13, FOX, 0.62),
    lamp: night.lamps.add({ at: { x: 0, y: -50, z: 0 }, color: "#ff7a30", power: 0.3, reach: 1.7, glow: 0.6 }),
  }));

  // Chōchin-obake: a paper lantern, one eye, a mouth, its tongue out; hopping on the walkway's middle.
  const paper = own(new MeshStandardMaterial({ color: "#f2c27e", emissive: "#ff8a2c", emissiveIntensity: 1.5, roughness: 0.85 }));
  const black = own(new MeshStandardMaterial({ color: "#141210", roughness: 0.6 }));
  const white = own(new MeshStandardMaterial({ color: "#f6f2ea", emissive: "#d8c8a8", emissiveIntensity: 0.35, roughness: 0.4 }));
  const red = own(new MeshStandardMaterial({ color: "#d8202c", emissive: "#6a0a10", emissiveIntensity: 0.6, roughness: 0.4 }));
  const ribs: Vector2[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    ribs.push(new Vector2(0.12 * Math.sin(Math.PI * (0.1 + 0.8 * t)) * (i % 2 ? 0.96 : 1), -0.15 + 0.3 * t));
  }
  const obake = new Group();
  const body = new Mesh(own(new LatheGeometry(ribs, 18)), paper);
  const caps = [0.165, -0.165].map((y) => {
    const m = new Mesh(own(new CylinderGeometry(0.075, 0.08, 0.035, 14)), black);
    m.position.y = y;
    return m;
  });
  const eye = new Mesh(own(new SphereGeometry(0.045, 14, 10)), white);
  eye.position.set(0.1, 0.045, 0);
  const pupil = new Mesh(own(new SphereGeometry(0.02, 10, 8)), black);
  pupil.position.set(0.14, 0.045, 0);
  const mouth = new Mesh(own(new BoxGeometry(0.03, 0.025, 0.12)), black);
  mouth.position.set(0.105, -0.05, 0);
  const tongue = new Mesh(own(new BoxGeometry(0.11, 0.012, 0.045)), red);
  tongue.position.set(0.15, -0.085, 0.015);
  tongue.rotation.z = -0.7;
  obake.add(body, ...caps, eye, pupil, mouth, tongue);
  group.add(obake);
  const walkway = walkwayLoop(plan);
  const ghostLamp = night.lamps.add({ at: { x: 0, y: 0, z: 0 }, color: "#ff9440", power: 0.8, reach: 2.4, glow: 0.8 });

  // Kodama where the camera sees them: by the bridge's end, under the pine, on the islet.
  const ground = (x: number, z: number) => new Vector3(x, Math.max(plan.level, plan.height(x, z)), z);
  const spots = [
    ground(plan.bridge.x + 0.5, plan.bridge.z - 0.62),
    ground(headland.x + headland.rx * 0.78, headland.z + 0.5),
    ground((islets[1]?.x ?? 0) - 0.22, islets[1]?.z ?? 0),
  ];
  const ghost = own(new MeshStandardMaterial({ color: "#eef3ea", emissive: "#a8d8c0", emissiveIntensity: 0.3, roughness: 0.6 }));
  surface(ghost, night, { lamps: 0.8 });
  const holes = own(new MeshBasicMaterial({ color: "#0b0c0e" }));
  const torsos = own(new CapsuleGeometry(0.026, 0.06, 4, 12));
  const skulls = own(new SphereGeometry(0.034, 16, 12));
  const eyes = own(new SphereGeometry(0.0055, 8, 6));
  const kodama = spots.map((spot, i) => {
    const k = new Group();
    const torso = new Mesh(torsos, ghost);
    torso.position.y = 0.055;
    const head = new Group();
    head.position.y = 0.128;
    const skull = new Mesh(skulls, ghost);
    skull.scale.set(1.12, 1, 1);
    head.add(skull);
    for (const [x, y] of [
      [-0.013, 0.006],
      [0.013, 0.006],
      [0, -0.01],
    ] as const) {
      const hole = new Mesh(eyes, holes);
      hole.position.set(x, y, 0.031);
      head.add(hole);
    }
    k.add(torso, head);
    k.scale.setScalar(1.6);
    k.position.copy(spot);
    group.add(k);
    return { k, head, y: k.position.y, phase: i * 3.1 + noise(i, 1) * 5 };
  });

  const over = new Vector3();
  const place = new Vector3();
  /** The viewer, in the diorama's units. */
  const eyeAt = new Vector3();
  const update = (t: number, waterY: number) => {
    eyeAt.copy(camera.position).divideScalar(plan.unit);
    // Hitodama: at home, but one crossing the battlefield now and then.
    const crossing = Math.floor(t / CROSS_EVERY) % wisps.length;
    const u = (t % CROSS_EVERY) / CROSS_FOR;
    wisps.forEach((w, i) => {
      const { home, phase } = w;
      w.at.set(
        home.x + home.r * Math.cos(t * 0.21 + phase) + 0.25 * Math.sin(t * 0.53 + phase),
        waterY + 0.5 + 0.16 * Math.sin(t * 0.7 + phase),
        home.z + home.r * 0.7 * Math.sin(t * 0.17 + phase * 1.3),
      );
      if (i === crossing && u < 1) {
        over.set(cx - (home.x - cx) * 0.45, plan.deck + 1.35, cz - (home.z - cz) * 0.25);
        w.at.lerp(over, smooth(Math.sin(Math.PI * u)));
      }
      const beat = 0.88 + 0.12 * Math.sin(t * 3.1 + phase) * Math.sin(t * 7.7 + phase);
      w.flame.move(w.at, t);
      w.flame.glow.value = beat;
      night.lamps.move(w.lamp, w.at.x, w.at.y, w.at.z);
      night.lamps.shine(w.lamp, beat);
    });
    // Kitsune-bi, one after the other.
    const passed = t % FOXES_EVERY;
    foxes.forEach((f, j) => {
      const uj = (passed / FOXES_FOR) * 1.25 - j * 0.05;
      const shown = uj > 0 && uj < 1;
      f.flame.mesh.visible = shown;
      const fade = shown ? Math.min(1, uj * 8, (1 - uj) * 8) * (0.85 + 0.15 * Math.sin(t * 9 + j * 1.7)) : 0;
      night.lamps.shine(f.lamp, fade);
      if (!shown) return;
      shore(uj, place);
      place.y += 0.05 * Math.sin(t * 3 + j);
      f.flame.move(place, t);
      f.flame.glow.value = fade;
      night.lamps.move(f.lamp, place.x, place.y, place.z);
    });
    // The lantern ghost.
    const step = obakeAt(t + 3, walkway.length);
    const p = walkway.at(step.s);
    const look = step.pause ? 0.6 * Math.sin(t * 1.6) : 0;
    obake.position.set(p.x, plan.deck + 0.27 + 0.15 * step.hop, p.z);
    // Its face towards the viewer (seen from above, it would show only its top), turned a little towards its way.
    place.copy(eyeAt).sub(obake.position);
    const facing = Math.atan2(-place.z, place.x);
    obake.rotation.y = facing + 0.35 * Math.sin(p.heading - facing) + look;
    const size = 1.45;
    obake.scale.set(size * (1 + 0.08 * step.hop), size * (1 - 0.1 * step.hop), size * (1 + 0.08 * step.hop));
    const flicker = 1 + 0.12 * Math.sin(t * 11);
    paper.emissiveIntensity = 1.4 * flicker;
    night.lamps.move(ghostLamp, p.x, plan.deck + 0.42 + 0.15 * step.hop, p.z);
    night.lamps.shine(ghostLamp, flicker);
    // Kodama: facing the viewer, rattling their heads in short bursts.
    for (const kd of kodama) {
      place.copy(eyeAt).sub(kd.k.position);
      kd.k.rotation.y = Math.atan2(place.x, place.z);
      const burst = (t + kd.phase) % 7;
      kd.head.rotation.z = burst < 1.2 ? 0.45 * Math.sin(burst * 38) * (1 - burst / 1.2) : 0;
      kd.k.position.y = kd.y + 0.006 * Math.sin(t * 2 + kd.phase);
    }
  };
  return {
    group,
    update,
    dispose() {
      for (const x of owned) x.dispose();
    },
  };
}

/**
 * The loop the lantern ghost hops along: the walkway's middle, half a walkway outside the rim (the mats lie inside it)
 * and half inside the stage's edge.
 */
export function walkwayLoop(plan: ShrinePlan): ReturnType<typeof loop> {
  return loop(plan.rim, WALK / 2, 0.3);
}
