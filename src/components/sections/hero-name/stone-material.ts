import { Color, MeshPhysicalMaterial, type IUniform, type Vector3 } from "three";
import {
  MARBLE_FRAGMENT_COLOR,
  MARBLE_FRAGMENT_HEAD,
  MARBLE_FRAGMENT_NORMAL,
  MARBLE_FRAGMENT_POLISH,
  MARBLE_FRAGMENT_ROUGHNESS,
  MARBLE_VERTEX_HEAD,
  MARBLE_VERTEX_SOLID,
} from "./marble-shader";

export interface StoneUniforms {
  uStoneLight: IUniform<Color>;
  uStoneDark: IUniform<Color>;
  uVein: IUniform<Color>;
  uVeinStrength: IUniform<number>;
  uPatina: IUniform<Color>;
  uGrime: IUniform<Color>;
  uDust: IUniform<Color>;
  uFresh: IUniform<Color>;
  uAge: IUniform<number>;
  uCrackScale: IUniform<number>;
  uBump: IUniform<number>;
}

export interface LetterUniforms extends StoneUniforms {
  uSolidOffset: IUniform<Vector3>;
  uSolidScale: IUniform<number>;
  uHeightScale: IUniform<number>;
  uHeightBase: IUniform<number>;
}

const STONE = {
  light: new Color("#dcdbd8"),
  dark: new Color("#b2b1ae"),
  vein: new Color("#8e9094"),
  veinStrength: 0.45,
};

const AGE = {
  patina: new Color("#efe4d1"),
  grime: new Color("#6e675d"),
  dust: new Color("#cdc1aa"),
  fresh: new Color("#e9e6df"),
  amount: 1,
  crackScale: 0.9,
  bump: 1,
};

export const FINISH = {
  roughness: 0.5,
  clearcoat: 0.45,
  clearcoatRoughness: 0.14,
  envIntensity: 0.45,
};

export function stoneMaterial(uniforms: LetterUniforms, cacheKey: string): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: FINISH.roughness,
    metalness: 0,
    clearcoat: FINISH.clearcoat,
    clearcoatRoughness: FINISH.clearcoatRoughness,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${MARBLE_VERTEX_HEAD}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${MARBLE_VERTEX_SOLID}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${MARBLE_FRAGMENT_HEAD}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${MARBLE_FRAGMENT_COLOR}`)
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>\n${MARBLE_FRAGMENT_ROUGHNESS}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>\n${MARBLE_FRAGMENT_NORMAL}`,
      )
      .replace(
        "#include <lights_fragment_begin>",
        `${MARBLE_FRAGMENT_POLISH}\n#include <lights_fragment_begin>`,
      );
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

export function stoneUniforms(): StoneUniforms {
  return {
    uStoneLight: { value: STONE.light },
    uStoneDark: { value: STONE.dark },
    uVein: { value: STONE.vein },
    uVeinStrength: { value: STONE.veinStrength },
    uPatina: { value: AGE.patina },
    uGrime: { value: AGE.grime },
    uDust: { value: AGE.dust },
    uFresh: { value: AGE.fresh },
    uAge: { value: AGE.amount },
    uCrackScale: { value: AGE.crackScale },
    uBump: { value: AGE.bump },
  };
}
