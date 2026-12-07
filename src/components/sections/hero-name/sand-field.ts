import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  SRGBColorSpace,
  ShaderMaterial,
  type Vector3,
} from "three";
import {
  SAND_MINERALS,
  pickMineral,
  scatterSand,
  stepSand,
  type SandGrain,
} from "@/lib/name-mark/sand";
import { FLOOR_PITCH } from "@/lib/name-mark/stage";
import type { FloorBounds, Random } from "@/lib/name-mark/wind";
import {
  blendedMaterial,
  remapFloor,
  type GroundFades,
  type GroundReflection,
} from "./ground-common";
import { SAND_FRAGMENT, SAND_VERTEX } from "./sand-shader";

export interface SandLook {
  sandLight: Vector3;
  sand: number;
}

export interface SandField {
  sand: Mesh;
  mirror: Mesh;
  layout: (width: number, view: number, em: number, pixel: number) => void;
  describe: () => void;
  write: () => void;
  step: (time: number, dt: number) => void;
  setLook: (look: SandLook) => void;
  dispose: () => void;
}

const SAND_MAX = 16000;
const SAND_DENSITY = 0.07;
const SAND_MIN = 120;
const SAND_SIZE = { coarse: [0.45, 1.1], fine: [0.35, 0.6] } as const;
const SAND_SHUTTER = 1 / 60;
const SAND_NEAR = 0.004;
const SAND_BEHIND = 0.75;

function mineral(random: Random): Color {
  const [r, g, b] = SAND_MINERALS[pickMineral(random)].rgb;
  const shade = 0.88 + random() * 0.24;
  return new Color().setRGB(
    Math.min(1, r * shade),
    Math.min(1, g * shade),
    Math.min(1, b * shade),
    SRGBColorSpace,
  );
}

export function createSandField(
  fades: GroundFades,
  reflection: GroundReflection,
  look: SandLook,
  random: Random,
): SandField {
  const sandBase = new PlaneGeometry(1, 1);
  const sandGeometry = new InstancedBufferGeometry();
  sandGeometry.index = sandBase.index;
  sandGeometry.setAttribute("position", sandBase.getAttribute("position"));
  const sandStart = new InstancedBufferAttribute(new Float32Array(SAND_MAX * 3), 3);
  const sandVelocity = new InstancedBufferAttribute(new Float32Array(SAND_MAX * 3), 3);
  const sandTone = new InstancedBufferAttribute(new Float32Array(SAND_MAX * 4), 4);
  sandStart.setUsage(DynamicDrawUsage);
  sandVelocity.setUsage(DynamicDrawUsage);
  sandGeometry.setAttribute("aStart", sandStart);
  sandGeometry.setAttribute("aVelocity", sandVelocity);
  sandGeometry.setAttribute("aTone", sandTone);
  sandGeometry.instanceCount = 0;

  const sandUniforms = {
    ...fades,
    uPixel: { value: 1 },
    uShutter: { value: SAND_SHUTTER },
    uBehind: { value: 1 },
    uStrength: { value: look.sand },
    uLight: { value: look.sandLight },
    uMirror: { value: 0 },
    uReflect: reflection.uReflect,
    uReflectFall: reflection.uReflectFall,
    uReflectTint: reflection.uReflectTint,
  };
  const sandMaterial = new ShaderMaterial({
    uniforms: sandUniforms,
    vertexShader: SAND_VERTEX,
    fragmentShader: SAND_FRAGMENT,
    transparent: true,
    premultipliedAlpha: true,
    blending: NormalBlending,
    depthTest: true,
    depthWrite: false,
  });
  const sandMirrorMaterial = blendedMaterial(SAND_VERTEX, SAND_FRAGMENT, {
    ...sandUniforms,
    uMirror: { value: 1 },
  });
  const sand = new Mesh(sandGeometry, sandMaterial);
  const mirror = new Mesh(sandGeometry, sandMirrorMaterial);
  sand.frustumCulled = false;
  mirror.frustumCulled = false;

  let grains: SandGrain[] = [];
  let count = 0;
  let floor: FloorBounds = { width: 1, near: -SAND_BEHIND, far: 0.5 };
  let em = 1;

  const describe = (): void => {
    grains.forEach((g, i) => {
      const tone = mineral(random);
      const range = g.fine ? SAND_SIZE.fine : SAND_SIZE.coarse;
      const size = range[0] + (range[1] - range[0]) * random() ** 1.6;
      sandTone.setXYZW(i, tone.r, tone.g, tone.b, size);
    });
    sandTone.needsUpdate = true;
  };

  const write = (): void => {
    const start = sandStart.array as Float32Array;
    const velocity = sandVelocity.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const g = grains[i];
      start[i * 3] = g.x * em;
      start[i * 3 + 1] = g.y * em;
      start[i * 3 + 2] = g.z * em;
      velocity[i * 3] = g.vx * em;
      velocity[i * 3 + 1] = g.vy * em;
      velocity[i * 3 + 2] = g.vz * em;
    }
    sandStart.needsUpdate = true;
    sandVelocity.needsUpdate = true;
    sandGeometry.instanceCount = count;
  };

  const layout = (width: number, view: number, nextEm: number, pixel: number): void => {
    em = nextEm;
    const next: FloorBounds = {
      width: width / em,
      near: -SAND_BEHIND,
      far: Math.max(SAND_NEAR * 2, view / (em * Math.sin(FLOOR_PITCH))),
    };
    if (grains.length === 0) {
      grains = scatterSand(SAND_MAX, next, random);
    } else {
      grains.forEach(remapFloor(floor, next));
    }
    floor = next;
    count = Math.min(grains.length, Math.max(SAND_MIN, Math.round(width * view * SAND_DENSITY)));
    sandUniforms.uPixel.value = pixel;
    sandUniforms.uBehind.value = SAND_BEHIND * em;
  };

  const step = (time: number, dt: number): void => {
    for (let i = 0; i < count; i++) stepSand(grains[i], time, dt, floor, random);
  };

  const setLook = (next: SandLook): void => {
    sandUniforms.uStrength.value = next.sand;
    sandUniforms.uLight.value = next.sandLight;
  };

  const dispose = (): void => {
    sandBase.dispose();
    sandGeometry.dispose();
    sandMaterial.dispose();
    sandMirrorMaterial.dispose();
  };

  return { sand, mirror, layout, describe, write, step, setLook, dispose };
}
