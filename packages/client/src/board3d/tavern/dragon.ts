/**
 * The hall's dragon (PLAN-AB), no larger than a plough horse, asleep on its rug before the fire, curled up like a cat: its
 * body follows one curve from the snout to the tip of the tail. It breathes (its flanks swell, its nostrils glow and
 * smoke), dreams (the tail's tip twitches), and opens an eye when the game gets loud. Its scales are drawn by its material.
 */
import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  DoubleSide,
  BufferGeometry as Geometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { merged, tube } from "../common/kit";
import { FLOOR, type Spot } from "./plan";
import { dress, type Room } from "./room";

/** What a vertex is made of: hide with scales, the belly's plates, a wing's skin, horn, an eye, a nostril. */
const HIDE = 0;
const WING = 1;
const HORN = 2;
const EYE = 3;
const NOSTRIL = 4;

/** Its spine, from the snout (0) to the tip of the tail (1): where, how thick. */
function spine(u: number): { at: Vector3; r: number } {
  // Around the curl: the neck, the back, the tail that comes round past the snout.
  const a = -0.75 + u * 7.0;
  const k = (from: number, to: number) => Math.min(1, Math.max(0, (u - from) / (to - from)));
  const smooth = (x: number) => x * x * (3 - 2 * x);
  const out = 0.36 + 0.2 * smooth(k(0.02, 0.3)) - 0.02 * smooth(k(0.4, 0.6)) + 0.34 * smooth(k(0.58, 1));
  let r = 0.075 + 0.045 * smooth(k(0.06, 0.16)) + 0.17 * smooth(k(0.16, 0.38)) - 0.13 * smooth(k(0.46, 0.64));
  r -= 0.135 * smooth(k(0.6, 1)) - 0.0;
  r = Math.max(0.012, r);
  const lift = 0.14 * Math.sin(Math.PI * k(0.03, 0.3)) ** 1.5;
  return { at: new Vector3(Math.sin(a) * out * 1.12, r * 0.86 + 0.03 + lift, Math.cos(a) * out), r };
}

export interface Dragon {
  mesh: Mesh;
  /** At rest, for the baked shadows. */
  geometry: BufferGeometry;
  /** Where it breathes out, and which way. */
  breath: Vector3;
  ahead: Vector3;
  /** `awake`: how far its eye is open. */
  update(time: number, awake: number): void;
  dispose(): void;
}

/** How deep its breath is at a moment: in slowly, out faster (0 to 1). */
export function breathing(time: number): number {
  const k = (time * 0.19) % 1;
  return k < 0.55 ? 0.5 - 0.5 * Math.cos((k / 0.55) * Math.PI) : 0.5 + 0.5 * Math.cos(((k - 0.55) / 0.45) * Math.PI);
}

/** How strong it breathes out at a moment. */
export function sigh(time: number): number {
  const k = (time * 0.19) % 1;
  return k < 0.55 ? 0 : Math.sin(((k - 0.55) / 0.45) * Math.PI) ** 2;
}

export function createDragon(room: Room, spot: Spot, size: number): Dragon {
  const parts: BufferGeometry[] = [];
  /** A part: what it is made of, how much it moves with the breath and with the tail's twitch. */
  const add = (
    g: BufferGeometry,
    kind: number,
    swell: number | ((p: Vector3) => number) = 0,
    twitch: number | ((i: number) => number) = 0,
  ) => {
    const at = g.getAttribute("position");
    const skin = new Float32Array(at.count * 4);
    const p = new Vector3();
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i);
      skin.set([kind, typeof swell === "number" ? swell : swell(p), typeof twitch === "number" ? twitch : twitch(i), 0], i * 4);
    }
    g.setAttribute("aSkin", new BufferAttribute(skin, 4));
    parts.push(g);
  };

  // The body, all of one curve.
  const N = 84;
  const around = 16;
  const points: Vector3[] = [];
  for (let i = 0; i <= N; i++) points.push(spine(i / N).at);
  const body = tube(points, (u) => spine(u).r, around);
  const chest = (p: Vector3) => {
    // The flanks: what lies along the back's curve, by the thickness there.
    const u = (Math.atan2(p.x / 1.12, p.z) + 0.75 + 2 * Math.PI) % (2 * Math.PI);
    return Math.hypot(p.x, p.z) < 0.92 ? Math.max(0, 1 - Math.abs(u / 7 - 0.4) / 0.2) : 0;
  };
  add(body, HIDE, chest, (i) => {
    const u = Math.floor(i / (around + 1)) / N;
    return Math.max(0, (u - 0.8) / 0.2) ** 1.5;
  });

  // Its back's crest: blades, tallest at the withers.
  for (let i = 5; i < N - 3; i += 2) {
    const u = i / N;
    const { at, r } = spine(u);
    const ahead = spine(u - 0.012).at;
    const way = ahead.clone().sub(at).normalize();
    const tall = 0.035 + r * 0.34;
    const g = new Geometry();
    const top = at.y + r * 0.93;
    const b = [at.clone().addScaledVector(way, tall * 0.75), at.clone().addScaledVector(way, -tall * 0.65)];
    const side = new Vector3(-way.z, 0, way.x).multiplyScalar(tall * 0.2);
    const tip = at.clone().addScaledVector(way, -tall * 0.75);
    const v = [
      [(b[0] as Vector3).x, top - 0.02, (b[0] as Vector3).z],
      [at.x + side.x, top - 0.02, at.z + side.z],
      [(b[1] as Vector3).x, top - 0.02, (b[1] as Vector3).z],
      [at.x - side.x, top - 0.02, at.z - side.z],
      [tip.x, top + tall, tip.z],
    ] as const;
    const f = [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4];
    g.setAttribute("position", new BufferAttribute(new Float32Array(f.flatMap((k) => [...(v[k] as readonly number[])])), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(f.length * 2), 2));
    g.computeVertexNormals();
    add(g, HORN, chest(at), Math.max(0, (u - 0.8) / 0.2) ** 1.5);
  }

  // The head, laid on the forepaws: skull, muzzle, jaw, brows, horns, one eye on each side.
  const neck = spine(0.03);
  const nose = spine(0).at.clone();
  const way = nose.clone().sub(spine(0.05).at).setY(0).normalize();
  const turn = Math.atan2(way.x, way.z);
  const head = new Matrix4().makeRotationY(turn).setPosition(neck.at.x, neck.at.y + 0.02, neck.at.z);
  const lump = (r: number, at: [number, number, number], scale: [number, number, number], kind = HIDE, sides = 12) => {
    const g = new SphereGeometry(r, sides, Math.round(sides * 0.7));
    g.scale(...scale);
    g.translate(...at);
    add(g.applyMatrix4(head), kind);
  };
  lump(0.115, [0, 0.03, 0], [1, 0.82, 1.15]);
  lump(0.082, [0, 0.0, 0.15], [0.92, 0.62, 1.55]);
  lump(0.07, [0, -0.045, 0.13], [0.95, 0.42, 1.6]);
  lump(0.03, [0, 0.036, 0.255], [1.5, 0.6, 0.9]);
  for (const s of [-1, 1]) {
    lump(0.042, [s * 0.066, 0.082, 0.055], [0.8, 0.55, 1.5]);
    lump(0.021, [s * 0.09, 0.052, 0.075], [0.55, 0.8, 1.15], EYE, 9);
    lump(0.011, [s * 0.032, 0.04, 0.272], [1, 0.8, 1], NOSTRIL, 7);
    const horn: Vector3[] = [];
    const small: Vector3[] = [];
    for (let i = 0; i <= 7; i++) {
      const k = i / 7;
      horn.push(
        new Vector3(s * (0.055 + 0.08 * Math.sin(k * 1.9)), 0.095 + 0.13 * k * (1.25 - 0.45 * k), -0.05 - 0.29 * k).applyMatrix4(
          head,
        ),
      );
      small.push(new Vector3(s * (0.1 + 0.055 * k), 0.02 + 0.02 * k, -0.02 - 0.12 * k).applyMatrix4(head));
    }
    add(
      tube(horn, (k) => 0.029 * (1 - 0.88 * k), 7),
      HORN,
    );
    add(
      tube(small, (k) => 0.018 * (1 - 0.85 * k), 6),
      HORN,
    );
  }

  // Its legs: a forepaw under the chin, the haunch, claws.
  const paw = (from: Vector3, knee: Vector3, foot: Vector3, r: number) => {
    const line: Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const k = i / 8;
      line.push(
        from
          .clone()
          .multiplyScalar((1 - k) ** 2)
          .addScaledVector(knee, 2 * k * (1 - k))
          .addScaledVector(foot, k * k),
      );
    }
    add(
      tube(line, (k) => r * (1 - 0.45 * k), 9),
      HIDE,
    );
    const ahead = foot.clone().sub(knee).setY(0).normalize();
    const g = new SphereGeometry(r * 0.75, 9, 6);
    g.scale(1, 0.6, 1);
    g.translate(foot.x, foot.y, foot.z);
    add(g, HIDE);
    for (const s of [-1, 0, 1]) {
      const c = ahead.clone().applyAxisAngle(new Vector3(0, 1, 0), s * 0.5);
      const a = foot.clone().addScaledVector(c, r * 0.6);
      add(
        tube(
          [
            a,
            a
              .clone()
              .addScaledVector(c, r * 0.6)
              .setY(a.y + 0.008),
            a
              .clone()
              .addScaledVector(c, r * 1.05)
              .setY(0.012),
          ],
          (k) => r * 0.24 * (1 - 0.8 * k),
          5,
        ),
        HORN,
      );
    }
  };
  const around2 = (u: number, off: number, y: number) => {
    const { at } = spine(u);
    const out = new Vector3(at.x, 0, at.z).normalize();
    return new Vector3(at.x + out.x * off, y, at.z + out.z * off);
  };
  paw(around2(0.24, 0.1, 0.12), around2(0.17, 0.32, 0.16), around2(0.09, 0.2, 0.045), 0.075);
  paw(around2(0.22, -0.14, 0.1), around2(0.14, -0.06, 0.12), around2(0.035, 0.12, 0.04), 0.07);
  {
    const { at } = spine(0.5);
    const out = new Vector3(at.x, 0, at.z).normalize();
    const g = new SphereGeometry(0.19, 12, 9);
    g.scale(1.05, 0.95, 1.05);
    g.translate(at.x + out.x * 0.14, 0.17, at.z + out.z * 0.14);
    add(g, HIDE, 0.3);
  }
  paw(around2(0.5, 0.26, 0.14), around2(0.44, 0.42, 0.13), around2(0.36, 0.33, 0.04), 0.085);

  // Its wings, folded along the back: an arm, four fingers, the skin between them hanging in folds.
  for (const s of [-1, 1]) {
    const root = spine(0.29);
    const inward = new Vector3(root.at.x, 0, root.at.z).normalize().multiplyScalar(s);
    const shoulder = root.at
      .clone()
      .addScaledVector(inward, root.r * 0.55)
      .setY(root.at.y + root.r * 0.72);
    const wristAt = spine(0.2);
    const wrist = wristAt.at
      .clone()
      .addScaledVector(inward, 0.17)
      .setY(root.at.y + root.r + 0.12);
    const tips = [0.62, 0.57, 0.51, 0.45].map((u, i) => {
      const { at, r } = spine(u);
      return at
        .clone()
        .addScaledVector(inward, r * (0.25 + 0.42 * i) + 0.02 * i)
        .setY(at.y + r * (0.98 - 0.2 * i));
    });
    const finger = (to: Vector3, k: number): Vector3 => {
      // Over the back, following its curve.
      const p = wrist.clone().lerp(to, k);
      const flat = Math.hypot(p.x, p.z);
      const want = Math.hypot(wrist.x, wrist.z) * (1 - k) + Math.hypot(to.x, to.z) * k;
      const f = want / Math.max(0.05, flat);
      return new Vector3(p.x * f, p.y + 0.1 * Math.sin(k * Math.PI), p.z * f);
    };
    add(
      tube(
        [
          shoulder,
          shoulder
            .clone()
            .lerp(wrist, 0.5)
            .setY(shoulder.y + 0.05),
          wrist,
        ],
        (k) => 0.036 - 0.01 * k,
        7,
      ),
      HIDE,
      0.8,
    );
    tips.forEach((t) => {
      const line: Vector3[] = [];
      for (let i = 0; i <= 12; i++) line.push(finger(t, i / 12));
      add(
        tube(line, (k) => 0.026 * (1 - 0.65 * k) + 0.003, 6),
        HIDE,
        0.8,
      );
    });
    const claw = wrist.clone().add(new Vector3(0, 0.07, 0));
    add(
      tube([wrist, wrist.clone().lerp(claw, 0.6), claw], (k) => 0.016 * (1 - 0.8 * k), 5),
      HORN,
      0.8,
    );
    // The skin, in one piece from the first finger to the last: it sags between them, its edge is cut in.
    const rows = 14;
    const folds = 6;
    const wide = (tips.length - 1) * folds;
    const skin: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= wide; j++) {
      const f = Math.min(tips.length - 2, Math.floor(j / folds));
      const c = j / folds - f;
      const hollow = Math.sin(c * Math.PI);
      const [from, to] = [tips[f] as Vector3, tips[f + 1] as Vector3];
      for (let i = 0; i <= rows; i++) {
        const k = (i / rows) * (1 - 0.14 * hollow);
        const p = finger(from, k).lerp(finger(to, k), c);
        p.y -= 0.075 * hollow * Math.sin(k * 2.7);
        skin.push(p.x, p.y, p.z);
        uv.push(j / folds, i / rows);
        if (j < wide && i < rows) {
          const n = j * (rows + 1) + i;
          index.push(n, n + 1, n + rows + 1, n + rows + 1, n + 1, n + rows + 2);
        }
      }
    }
    const g = new Geometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(skin), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    // (At the wrist every fold meets: no face there has a side to give a normal by; the next row's.)
    const n = g.getAttribute("normal");
    for (let j = 0; j <= wide; j++) {
      const k = j * (rows + 1);
      n.setXYZ(k, n.getX(k + 1), n.getY(k + 1), n.getZ(k + 1));
    }
    add(g, WING, 0.8);
  }

  const geometry = merged(parts);
  const to = new Matrix4()
    .makeRotationY(spot.turn)
    .scale(new Vector3(size, size, size))
    .setPosition(spot.x, FLOOR + 0.02, spot.z);
  geometry.applyMatrix4(to);

  const uBreath = { value: 0 };
  const uAwake = { value: 0 };
  const uSigh = { value: 0 };
  const uTwitch = { value: 0 };
  const uHeart = { value: new Vector3(spot.x, FLOOR, spot.z) };
  const material = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.42, metalness: 0.25, side: DoubleSide });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, {
      uBreath,
      uAwake,
      uSigh,
      uTwitch,
      uHeart,
      uHide: { value: new Color("#8a120d") },
      uBelly: { value: new Color("#c4883a") },
      uSkin: { value: new Color("#8a3014") },
      uHorn: { value: new Color("#2a1c14") },
    });
    shader.vertexShader = `attribute vec4 aSkin;
varying vec4 vSkin;
varying vec2 vScale;
varying float vUnder;
uniform float uBreath;
uniform float uTwitch;
uniform vec3 uHeart;
${shader.vertexShader.replace(
  "#include <begin_vertex>",
  /* glsl */ `#include <begin_vertex>
  vSkin = aSkin;
  vScale = uv;
  vUnder = objectNormal.y;
  transformed += objectNormal * aSkin.y * (uBreath - 0.3) * 0.055;
  transformed.y += aSkin.y * uBreath * 0.03;
  // Dreaming: the tail's tip lifts and falls back.
  transformed.y += aSkin.z * max(0.0, uTwitch) * 0.12;
  transformed.xz += normalize(transformed.xz - uHeart.xz + 1e-4) * aSkin.z * uTwitch * 0.1;`,
)}`;
    shader.fragmentShader = `varying vec4 vSkin;
varying vec2 vScale;
varying float vUnder;
uniform float uAwake;
uniform float uSigh;
uniform vec3 uHide;
uniform vec3 uBelly;
uniform vec3 uSkin;
uniform vec3 uHorn;
float gloss;
vec3 embers;
/** Scales in staggered rows: how high the one here is, its own shade. */
vec3 scaleAt(vec2 p) {
  vec2 best = vec2(0.0);
  float high = -1.0;
  for (int k = 0; k < 2; k++) {
    float row = floor(p.y) + float(k);
    float x = p.x + 0.5 * mod(row, 2.0);
    vec2 d = vec2(fract(x) - 0.5, p.y - row);
    float r = length(d * vec2(1.05, 0.62));
    float h = 1.0 - r * 1.35 + 0.35 * float(k);
    if (r < 0.62 && h > high) { high = h; best = vec2(floor(x), row); }
  }
  return vec3(max(high, 0.0), best);
}
${shader.fragmentShader
  .replace(
    "#include <color_fragment>",
    /* glsl */ `#include <color_fragment>
  gloss = 0.42;
  embers = vec3(0.0);
  float kind = floor(vSkin.x + 0.5);
  if (kind < 0.5) {
    vec3 s = scaleAt(vec2(vScale.x * 11.0, vScale.y * 52.0));
    float shade = texture2D(uNoise, s.yz * vec2(0.071, 0.013) + 0.3).g;
    vec3 hide = uHide * (0.45 + 1.1 * shade);
    hide = mix(hide * 0.1, hide * 1.9, smoothstep(0.3, 1.25, s.x));
    // Gold towards the belly, darker on the back.
    hide = mix(hide, uBelly * (0.35 + 0.8 * s.x), smoothstep(0.1, -0.5, vUnder) * 0.8);
    hide *= mix(1.0, 0.62, smoothstep(0.55, 0.98, vUnder));
    diffuseColor.rgb = hide;
    gloss = mix(0.75, 0.34, smoothstep(0.3, 1.2, s.x));
  } else if (kind < 1.5) {
    // Veined; lighter in the hollows between the fingers, where it is thin.
    float fold = texture2D(uNoise, vScale * vec2(0.35, 0.09)).b;
    float thin = sin(fract(vScale.x) * 3.1416);
    diffuseColor.rgb = uSkin * (0.25 + 0.6 * fold + 0.75 * thin) * mix(1.0, 0.6, vScale.y);
    // The fire shows through the thin skin.
    embers = uSkin * vec3(1.0, 0.4, 0.15) * 0.22 * thin;
    gloss = 0.55;
  } else if (kind < 2.5) {
    diffuseColor.rgb = uHorn;
    gloss = 0.3;
  } else if (kind < 3.5) {
    diffuseColor.rgb = mix(uHide * 0.35, vec3(0.05), uAwake);
    embers = vec3(1.0, 0.62, 0.08) * 5.0 * uAwake;
    gloss = 0.2;
  } else {
    diffuseColor.rgb = vec3(0.01);
    embers = vec3(1.0, 0.3, 0.05) * (0.4 + 7.0 * uSigh);
  }`,
  )
  .replace("#include <roughnessmap_fragment>", "float roughnessFactor = gloss;")
  .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += embers;")}`;
  };
  material.customProgramCacheKey = () => "tavern-dragon";
  dress(material, room);
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const breath = new Vector3(0, 0.045, 0.3).applyMatrix4(head).applyMatrix4(to);
  return {
    mesh,
    geometry,
    breath,
    ahead: new Vector3(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), turn + spot.turn),
    update(time, awake) {
      uBreath.value = breathing(time);
      uSigh.value = sigh(time);
      uAwake.value = awake;
      // Now and then, a few beats of the tail.
      const dream = Math.max(0, Math.sin(time * 0.17) - 0.55) / 0.45;
      uTwitch.value = dream * Math.sin(time * 4.1) + 0.18 * Math.sin(time * 0.6);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
