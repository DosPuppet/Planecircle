/**
 * The hall's floor (PLAN-AB): old flagstones, a step below the table's top, worn smooth by the regulars, dark under the
 * table and where the hall goes on into the night; on it, the dragon's rug. Every flame's shadows lie on both
 * (`shadows.ts`).
 */
import { Mesh, type MeshStandardMaterial, PlaneGeometry, Vector4, type WebGLProgramParametersWithUniforms } from "three";
import type { ArenaMaterial } from "../assets";
import { tiledMaterial } from "../common/materials";
import { FLOOR, GROWN, RUG, type TavernPlan } from "./plan";
import { dress, type Room } from "./room";

/** The rug, woven in the floor's shader: blue, a star in its middle, a zigzag of red and gold between two bands around it. */
const WOVEN = /* glsl */ `
  vec2 rAway = vPlace.xz - uRug.xy;
  vec2 rAt = vec2(uRug.z * rAway.x - uRug.w * rAway.y, uRug.w * rAway.x + uRug.z * rAway.y) / vec2(${(RUG.x * GROWN).toFixed(4)}, ${(RUG.z * GROWN).toFixed(4)});
  float rFar = length(rAt);
  float fRug = smoothstep(1.05, 1.035, rFar);
  if (fRug > 0.0) {
    float rTurn = atan(rAt.x, rAt.y) / 6.2832;
    float rTooth = abs(fract(rTurn * 26.0) - 0.5) * 2.0;
    vec3 rBlue = vec3(0.012, 0.045, 0.11);
    vec3 rGold = vec3(0.56, 0.31, 0.07);
    vec3 rRed = vec3(0.17, 0.013, 0.014);
    // From the middle out: the star, the field and its flowers, a band, the zigzag, a band, the hem.
    float rStar = 0.24 + 0.17 * pow(abs(fract(rTurn * 8.0) - 0.5) * 2.0, 2.0);
    vec3 rug = mix(rRed, rBlue, smoothstep(-0.008, 0.008, rFar - rStar));
    rug = mix(rGold, rug, smoothstep(0.012, 0.024, abs(rFar - rStar - 0.02)));
    vec2 rFlower = vec2(fract(rTurn * 16.0) - 0.5, (rFar - 0.53) * 7.0);
    rug = mix(rGold, rug, smoothstep(0.16, 0.26, length(rFlower)));
    rug = mix(rug, mix(rRed, rGold, smoothstep(-0.012, 0.012, (rFar - 0.68) - 0.13 * rTooth)), smoothstep(0.672, 0.684, rFar));
    rug = mix(rug, rBlue, smoothstep(0.816, 0.828, rFar));
    rug = mix(rGold, rug, smoothstep(0.014, 0.024, abs(rFar - 0.9)));
    rug = mix(rug, rRed, smoothstep(0.96, 0.972, rFar));
    // Its wool: uneven, worn where it sleeps.
    float rWool = texture2D(uNoise, rAt * 2.3).b;
    rug *= 0.6 + 0.75 * rWool;
    diffuseColor.rgb = mix(diffuseColor.rgb, rug * 1.5, fRug);
  }`;

export interface Floor {
  mesh: Mesh;
  dispose(): void;
}

export function createFloor(o: { plan: TavernPlan; material: ArenaMaterial | undefined; room: Room }): Floor {
  const { table: t, dragon } = o.plan;
  const [x0, x1, z0, z1] = [t.x0 - 16, t.x1 + 16, t.z0 - 14, t.z1 + 5];
  const g = new PlaneGeometry(x1 - x0, z1 - z0);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, FLOOR, (z0 + z1) / 2);
  const at = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i), -at.getZ(i));
  const material = tiledMaterial(o.material, o.material?.tile ?? 5) as MeshStandardMaterial;
  material.envMapIntensity = 0.5;
  const under = {
    uUnder: { value: new Vector4(t.x0, t.z0, t.x1, t.z1) },
    uRug: { value: new Vector4(dragon.x, dragon.z, Math.cos(dragon.turn), Math.sin(dragon.turn)) },
  };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, under);
    shader.fragmentShader = `uniform vec4 uUnder;\nuniform vec4 uRug;\n${shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
  // How far from the table: under it no light of the room comes, far from it the hall is dark.
  vec2 fOut = max(uUnder.xy - vPlace.xz, vPlace.xz - uUnder.zw);
  float fAway = max(fOut.x, fOut.y);
  float fRoom = smoothstep(-0.9, 0.9, fAway) * smoothstep(13.0, 5.0, fAway);
  vec4 fNoise = texture2D(uNoise, vPlace.xz * 0.05 + 0.6);
  // Spilt ale, soot, straw trodden in.
  diffuseColor.rgb *= (0.55 + 0.7 * smoothstep(0.3, 0.7, fNoise.r)) * mix(0.25, 1.0, fRoom);
  float fWet = smoothstep(0.66, 0.78, fNoise.g);
  ${WOVEN}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\n  roughnessFactor = mix(min(1.0, roughnessFactor * mix(1.12, 0.45, fWet)), 0.95, fRug);",
      )
      .replace(
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\n  normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), fRug));",
      )
      .replace(
        "#include <aomap_fragment>",
        "#include <aomap_fragment>\n  reflectedLight.indirectDiffuse *= fRoom;\n  reflectedLight.indirectSpecular *= fRoom;",
      )}`;
  };
  material.customProgramCacheKey = () => "tavern-floor";
  dress(material, o.room, { plane: "floor" });
  const mesh = new Mesh(g, material);
  mesh.receiveShadow = true;
  return {
    mesh,
    dispose() {
      g.dispose();
      material.dispose();
    },
  };
}
