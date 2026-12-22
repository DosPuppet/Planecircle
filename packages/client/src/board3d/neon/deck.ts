/**
 * The deck under the battlefields (PLAN-AA): a landing pad of wet asphalt, its markings worn by the wheels, plates of metal
 * on the ledge around it. The rain has left puddles; it still draws rings in them. All of it mirrors the city: the puddles
 * sharply, the rest drawn out towards the viewer as wet ground does, each neon a long streak.
 */
import {
  BufferGeometry,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  PlaneGeometry,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { ArenaMaterial } from "../assets";
import { tiled, tiledMaterial } from "../common/materials";
import type { Air } from "./air";
import type { NeonPlan } from "./plan";
import type { Sheen } from "./sheen";
import { surface, type TrainLight } from "./surface";

/** The markings: yellow paint (red), white paint (green), the joints between the slabs (blue). */
function markings(plan: NeonPlan): CanvasTexture {
  const { roof, stage, mats, rim } = plan;
  const w = roof.x1 - roof.x0;
  const d = roof.z1 - roof.z0;
  const k = Math.min(100, 2048 / w);
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(d * k);
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = "#000";
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = "lighter";
  g.setTransform(k, 0, 0, k, -roof.x0 * k, -roof.z0 * k);
  // Joints: slabs of about two units and a half.
  g.fillStyle = "#0000ff";
  const cols = Math.round((stage.x1 - stage.x0) / 2.6);
  for (let i = 1; i < cols; i++)
    g.fillRect(stage.x0 + (i * (stage.x1 - stage.x0)) / cols - 0.012, stage.z0, 0.024, stage.z1 - stage.z0);
  const rows = Math.round((stage.z1 - stage.z0) / 2.3);
  for (let i = 1; i < rows; i++)
    g.fillRect(stage.x0, stage.z0 + (i * (stage.z1 - stage.z0)) / rows - 0.012, stage.x1 - stage.x0, 0.024);
  // A border of yellow and black stripes.
  const band = 0.17;
  const stripes = (x: number, z: number, lw: number, ld: number) => {
    g.save();
    g.beginPath();
    g.rect(x, z, lw, ld);
    g.clip();
    g.fillStyle = "#ff0000";
    const step = 0.34;
    for (let s = x - ld - step; s < x + lw + step; s += step) {
      g.beginPath();
      g.moveTo(s, z + ld);
      g.lineTo(s + step / 2, z + ld);
      g.lineTo(s + step / 2 + ld, z);
      g.lineTo(s + ld, z);
      g.fill();
    }
    g.restore();
  };
  const sw = stage.x1 - stage.x0;
  const sd = stage.z1 - stage.z0;
  stripes(stage.x0, stage.z0, sw, band);
  stripes(stage.x0, stage.z1 - band, sw, band);
  // (Along the sides the same stripes, turned with them.)
  for (const x of [stage.x0, stage.x1 - band]) {
    g.save();
    g.beginPath();
    g.rect(x, stage.z0 + band, band, sd - 2 * band);
    g.clip();
    g.fillStyle = "#ff0000";
    for (let s = stage.z0; s < stage.z1 + 1; s += 0.34) {
      g.beginPath();
      g.moveTo(x, s);
      g.lineTo(x + band, s - band);
      g.lineTo(x + band, s - band + 0.17);
      g.lineTo(x, s + 0.17);
      g.fill();
    }
    g.restore();
  }
  // The pad's circles, around the middle of the table.
  const cx = (rim.x0 + rim.x1) / 2;
  const cz = (rim.z0 + rim.z1) / 2;
  g.strokeStyle = "#00ff00";
  for (const [r, lw] of [
    [6.05, 0.1],
    [6.3, 0.03],
    [2.6, 0.07],
  ] as const) {
    g.lineWidth = lw;
    g.beginPath();
    g.arc(cx, cz, r, 0, Math.PI * 2);
    g.stroke();
  }
  // Between the battlefields: a double line, arrows towards each side.
  const upper = mats.reduce((z, b) => (b.z1 < cz + 1 ? Math.max(z, b.z1) : z), rim.z0);
  const lower = mats.reduce((z, b) => (b.z0 > cz - 2 ? Math.min(z, b.z0) : z), rim.z1);
  if (lower - upper > 0.3 && lower - upper < 2) {
    const m = (lower + upper) / 2;
    g.fillStyle = "#00ff00";
    for (let x = rim.x0 + 1.6; x < rim.x1 - 1; x += 1.3) {
      if (Math.abs(x - cx) < 1.6) continue;
      g.fillRect(x, m - 0.022, 0.72, 0.044);
    }
    g.fillStyle = "#ff0000";
    for (const side of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const x = cx + side * (0.35 + i * 0.36);
        g.beginPath();
        g.moveTo(x, m - 0.15);
        g.lineTo(x + side * 0.15, m);
        g.lineTo(x, m + 0.15);
        g.lineTo(x + side * 0.11, m + 0.15);
        g.lineTo(x + side * 0.26, m);
        g.lineTo(x + side * 0.11, m - 0.15);
        g.fill();
      }
  }
  // Stencils in the walkway's corners.
  g.fillStyle = "#00ff00";
  g.font = "bold 0.34px monospace";
  g.textBaseline = "middle";
  for (const [text, x, z] of [
    ["PAD 88", stage.x0 + 0.5, stage.z1 - 0.38],
    ["KEEP CLEAR", stage.x1 - 3, stage.z1 - 0.38],
    ["PAD 88", stage.x1 - 2.1, stage.z0 + 0.4],
  ] as const)
    g.fillText(text, x, z);
  const t = new CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

export interface Deck {
  mesh: Mesh;
  /** Drawn before anything else: the mirror is taken then. */
  trigger: Mesh;
  /** The number of samples of the mirror (0: none). */
  setMirror(taps: number): void;
  dispose(): void;
}

export function createDeck(o: {
  plan: NeonPlan;
  materials: Record<string, ArenaMaterial>;
  air: Air;
  sheen: Sheen;
  train: TrainLight;
}): Deck {
  const { plan, materials } = o;
  const { roof, stage, deck } = plan;
  const w = roof.x1 - roof.x0;
  const d = roof.z1 - roof.z0;
  const geometry = new PlaneGeometry(w, d);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate((roof.x0 + roof.x1) / 2, deck, (roof.z0 + roof.z1) / 2);
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i), -position.getZ(i));
  const material = tiledMaterial(materials.asphalt, materials.asphalt?.tile ?? 4, "#ffffff");
  material.envMapIntensity = 0.5;
  const plates = { map: tiled(materials.deck?.map, 1 / 1.7), arm: tiled(materials.deck?.arm, 1 / 1.7) };
  const paint = markings(plan);
  const local = {
    uPaint: { value: paint },
    uPlates: { value: plates.map },
    uPlatesArm: { value: plates.arm },
    uStage: { value: [stage.x0, stage.z0, stage.x1, stage.z1] },
    uRoofAt: { value: [roof.x0, roof.z0, 1 / w, 1 / d] },
  };
  material.defines = { ...material.defines, TAPS: 0 };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, local);
    shader.fragmentShader = `uniform sampler2D uPaint;
uniform sampler2D uPlates;
uniform sampler2D uPlatesArm;
uniform vec4 uStage;
uniform vec4 uRoofAt;
${shader.fragmentShader
  .replace(
    "#include <color_fragment>",
    /* glsl */ `#include <color_fragment>
  vec2 dAt = vPlace.xz;
  vec4 dNoise = texture2D(uNoise, dAt * 0.071);
  float dGrain = texture2D(uNoise, dAt * 0.53).b;
  // The ledge around the pad: plates of metal.
  vec2 dOut = max(uStage.xy - dAt, dAt - uStage.zw);
  float dLedge = step(0.0, max(dOut.x, dOut.y));
  vec3 dPlate = texture2D(uPlates, dAt / 1.7).rgb;
  float dGrey = dot(dPlate, vec3(0.4, 0.4, 0.2));
  diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.5, 0.52, 0.58), mix(vec3(dGrey), dPlate, 0.35) * vec3(0.8, 0.88, 1.0), dLedge);
  // The paint, worn.
  vec3 dPaint = texture2D(uPaint, vec2((dAt.x - uRoofAt.x) * uRoofAt.z, 1.0 - (dAt.y - uRoofAt.y) * uRoofAt.w)).rgb;
  float dWorn = smoothstep(0.28, 0.5, dNoise.g * 0.5 + dGrain * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.36, 0.03), dPaint.r * dWorn * 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.45, 0.48), dPaint.g * dWorn * 0.55);
  diffuseColor.rgb *= 1.0 - 0.7 * dPaint.b;
  // Puddles: where the ground is low; around them it is soaked.
  float dLow = dNoise.r * 0.7 + dNoise.g * 0.24 + (dGrain - 0.5) * 0.022 + 0.05 * dPaint.b;
  float dPool = smoothstep(0.52, 0.56, dLow);
  float dWet = smoothstep(0.32, 0.53, dLow);
  diffuseColor.rgb *= mix(0.72, 0.3, dPool);
  vec2 dRings = dPool > 0.01 ? ringsAt(dAt, uTime) * dPool * 0.6 : vec2(0.0);`,
  )
  .replace(
    "#include <roughnessmap_fragment>",
    /* glsl */ `#include <roughnessmap_fragment>
  vec3 dArm = texture2D(uPlatesArm, dAt / 1.7).rgb;
  roughnessFactor = mix(mix(roughnessFactor * 0.62, dArm.g * 0.7, dLedge) * mix(1.0, 0.55, dWet), 0.06, dPool);`,
  )
  .replace("#include <metalnessmap_fragment>", "float metalnessFactor = 0.0;")
  .replace(
    "#include <normal_fragment_maps>",
    /* glsl */ `#include <normal_fragment_maps>
  vec3 dUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  normal = normalize(mix(normal, dUp, max(dPool, dWet * 0.45)));
  normal = normalize(normal + (viewMatrix * vec4(dRings.x, 0.0, dRings.y, 0.0)).xyz * 0.4);`,
  )
  .replace(
    "#include <opaque_fragment>",
    /* glsl */ `#if TAPS > 0
  {
    vec3 mN = inverseTransformDirection(normal, viewMatrix);
    vec3 mV = normalize(cameraPosition * uUnit - vPlace);
    float mFacing = max(dot(mN, mV), 0.0);
    vec3 mR = reflect(-mV, vec3(0.0, 1.0, 0.0));
    vec2 mLean = mN.xz * vec2(1.1, 1.5);
    vec3 mSeen = vec3(0.0);
    // Wet ground: its grains lean every way, most of all towards the viewer. Standing water, a little: the wind on it.
    float mReach = mix(2.6, 0.55, dPool);
    for (int i = 0; i < TAPS; i++) {
      float k = (float(i) + 0.5) / float(TAPS) - 0.4;
      mSeen += mirrored((vPlace + vec3(mLean.x, 0.0, mLean.y + k * mReach)) / uUnit, vPlace, mR, mix(2.7, 1.3, dPool));
    }
    mSeen /= float(TAPS);
    float mShare = mix(mix(0.12, 0.3, dWet), 0.46, dPool) * (0.6 + 0.4 * pow(1.0 - mFacing, 2.0)) * (1.0 - 0.5 * dPaint.b);
    outgoingLight += mSeen * mShare * mix(0.55 + 0.9 * dGrain, 1.0, dPool);
  }
  #endif
  // The lines of light beside it, on its film of water.
  outgoingLight += linesOn(vPlace.xz + dRings * 0.3) * mix(mix(0.012, 0.05, dWet) * (0.3 + 1.4 * dGrain), 0.075, dPool);
  #include <opaque_fragment>`,
  )}`;
  };
  material.customProgramCacheKey = () => "city-deck";
  surface(material as MeshStandardMaterial, o.air, o.sheen, o.train, { lines: 3.2 });
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 3;
  // An empty shape, drawn before all the rest: the mirror's picture is taken when it is.
  const nothing = new BufferGeometry();
  const none = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  nothing.setAttribute("position", position.clone());
  nothing.setIndex([0, 0, 0]);
  const trigger = new Mesh(nothing, none);
  trigger.frustumCulled = false;
  trigger.renderOrder = -10;
  return {
    mesh,
    trigger,
    setMirror(taps) {
      if (material.defines && material.defines.TAPS === taps) return;
      material.defines = { ...material.defines, TAPS: taps };
      material.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      nothing.dispose();
      none.dispose();
      material.dispose();
      paint.dispose();
      plates.map?.dispose();
      plates.arm?.dispose();
    },
  };
}
