import {
  Color,
  DoubleSide,
  Euler,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  NoBlending,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector2,
  Vector3,
  type IUniform,
  type Texture,
} from "three";
import type { LeafAtlas } from "@/lib/name-mark/leaf-atlas";
import { FLOOR_PITCH } from "@/lib/name-mark/stage";
import {
  scatterLeaves,
  stepLeaf,
  type FloorBounds,
  type LeafState,
  type Random,
} from "@/lib/name-mark/wind";
import {
  blendedMaterial,
  remapFloor,
  type GroundFades,
  type GroundReflection,
} from "./ground-common";
import { LEAF_FRAGMENT, LEAF_VERTEX, SHADOW_FRAGMENT, SHADOW_VERTEX } from "./leaf-shader";
import { FILL, KEY } from "./scene-light";

export interface LeafLook {
  reflect: number;
  reflectTint: Vector3;
  shadow: number;
}

export interface LeafShare extends GroundReflection {
  uKeyDir: IUniform<Vector3>;
  uKeyColor: IUniform<Color>;
  uFillDir: IUniform<Vector3>;
  uFillColor: IUniform<Color>;
  uSky: IUniform<Vector3>;
  uGround: IUniform<Vector3>;
}

export interface LeafField {
  leaves: InstancedMesh;
  mirrors: InstancedMesh;
  shadows: InstancedMesh;
  share: LeafShare;
  layout: (width: number, view: number, em: number) => FloorBounds;
  describe: () => void;
  write: () => void;
  step: (time: number, dt: number) => void;
  ready: () => boolean;
  setAtlas: (texture: Texture, atlas: LeafAtlas) => void;
  setLook: (look: LeafLook) => void;
  dispose: () => void;
}

const LEAF_COUNT = 14;
const LEAF_SIZE = { em: 0.15, min: 16, max: 46 };
const NEAR = 0.03;
const REFLECT_FALL = 0.6;
const SKY = new Vector3(0.2, 0.22, 0.25);
const GROUND_BOUNCE = new Vector3(0.05, 0.045, 0.04);
const SHAPES: ReadonlyArray<readonly [number, number, number]> = [
  [0.35, 0.25, 0.05],
  [0.2, 0.45, 0.1],
  [0.25, 0.3, 0],
  [0.4, 0.35, 0.15],
  [0.15, 0.2, 0],
  [0.5, 0.2, 0.1],
  [0.9, 0.8, 0.3],
  [0.15, 0.15, 0.05],
];

export function createLeafField(fades: GroundFades, look: LeafLook, random: Random): LeafField {
  const keyDir = KEY.direction.clone().normalize();
  const fillDir = FILL.direction.clone().normalize();
  const keyColor = new Color(KEY.color).multiplyScalar(KEY.intensity / Math.PI);
  const fillColor = new Color(FILL.color).multiplyScalar(FILL.intensity / Math.PI);
  const shadowRun = new Vector2(-keyDir.x / keyDir.y, -keyDir.z / keyDir.y);

  const leafGeometry = new PlaneGeometry(1, 1, 8, 8).rotateX(-Math.PI / 2);
  const atlasAttr = new InstancedBufferAttribute(new Float32Array(LEAF_COUNT * 4), 4);
  const shapeAttr = new InstancedBufferAttribute(new Float32Array(LEAF_COUNT * 4), 4);
  const toneAttr = new InstancedBufferAttribute(new Float32Array(LEAF_COUNT * 3), 3);
  leafGeometry.setAttribute("aAtlas", atlasAttr);
  leafGeometry.setAttribute("aShape", shapeAttr);
  leafGeometry.setAttribute("aTone", toneAttr);

  const leafUniforms = {
    ...fades,
    uAtlas: { value: null as Texture | null },
    uKeyDir: { value: keyDir },
    uKeyColor: { value: keyColor },
    uFillDir: { value: fillDir },
    uFillColor: { value: fillColor },
    uSky: { value: SKY },
    uGround: { value: GROUND_BOUNCE },
    uMirror: { value: 0 },
    uReflect: { value: look.reflect },
    uReflectFall: { value: 1 },
    uReflectTint: { value: look.reflectTint },
  };
  const leafMaterial = new ShaderMaterial({
    uniforms: leafUniforms,
    vertexShader: LEAF_VERTEX,
    fragmentShader: LEAF_FRAGMENT,
    side: DoubleSide,
    blending: NoBlending,
    alphaToCoverage: true,
  });
  const mirrorUniforms = { ...leafUniforms, uMirror: { value: 1 } };
  const mirrorMaterial = blendedMaterial(LEAF_VERTEX, LEAF_FRAGMENT, mirrorUniforms);

  const leaves = new InstancedMesh(leafGeometry, leafMaterial, LEAF_COUNT);
  const mirrors = new InstancedMesh(leafGeometry, mirrorMaterial, LEAF_COUNT);
  mirrors.instanceMatrix = leaves.instanceMatrix;
  leaves.frustumCulled = false;
  mirrors.frustumCulled = false;

  const shadowGeometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowAtlas = new InstancedBufferAttribute(new Float32Array(LEAF_COUNT * 4), 4);
  const shadeAttr = new InstancedBufferAttribute(new Float32Array(LEAF_COUNT), 1);
  shadowGeometry.setAttribute("aAtlas", shadowAtlas);
  shadowGeometry.setAttribute("aShade", shadeAttr);
  const shadowUniforms = {
    ...fades,
    uAtlas: leafUniforms.uAtlas,
    uStrength: { value: look.shadow },
  };
  const shadows = new InstancedMesh(
    shadowGeometry,
    blendedMaterial(SHADOW_VERTEX, SHADOW_FRAGMENT, shadowUniforms),
    LEAF_COUNT,
  );
  shadows.frustumCulled = false;

  let states: LeafState[] = [];
  let floor: FloorBounds = { width: 1, near: NEAR, far: 0.5 };
  let em = 1;
  let leafPx = LEAF_SIZE.min;
  let atlas: LeafAtlas | null = null;
  let atlasRatio = 2;
  let time = 0;
  let ready = false;

  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const euler = new Euler(0, 0, 0, "YXZ");
  const place = new Vector3();
  const scale = new Vector3();

  const describe = (): void => {
    states.forEach((leaf, i) => {
      const entry = atlas?.leaves[leaf.kind % (atlas?.leaves.length ?? 1)];
      const shape = SHAPES[leaf.kind % SHAPES.length];
      const jitter = (): number => 0.75 + random() * 0.5;
      if (entry) {
        atlasAttr.setXYZW(i, entry.u, entry.v, entry.w, entry.h);
        shadowAtlas.setXYZW(i, entry.u, entry.v, entry.w, entry.h);
      }
      shapeAttr.setXYZW(i, shape[0] * jitter(), shape[1] * jitter(), shape[2] * jitter(), random());
      const tone = 0.86 + random() * 0.24;
      toneAttr.setXYZ(i, tone, tone * (0.96 + random() * 0.06), tone * (0.9 + random() * 0.1));
    });
    atlasAttr.needsUpdate = true;
    shadowAtlas.needsUpdate = true;
    shapeAttr.needsUpdate = true;
    toneAttr.needsUpdate = true;
  };

  const extent = (leaf: LeafState): { width: number; length: number } => {
    const entry = atlas?.leaves[leaf.kind % (atlas?.leaves.length ?? 1)];
    const ratio = entry ? (entry.w * atlasRatio) / entry.h : 0.7;
    const size = (leaf.size / LEAF_SIZE.em) * leafPx;
    return ratio >= 1
      ? { width: size, length: size / ratio }
      : { width: size * ratio, length: size };
  };

  const write = (): void => {
    states.forEach((leaf, i) => {
      const { width, length } = extent(leaf);
      const shape = SHAPES[leaf.kind % SHAPES.length];
      const crown = ((shape[0] + shape[1] + Math.abs(shape[2])) / 4) * 1.25 * length;
      const lift = 0.5 * (1 - Math.cos(leaf.flip)) * crown;
      const height = leaf.y * em + lift;
      const tilt = leaf.y > 0 ? Math.sin(leaf.phase + time * 5) * 0.5 : 0;
      euler.set(tilt, leaf.yaw, leaf.flip);
      rotation.setFromEuler(euler);
      place.set(leaf.x * em, height, leaf.z * em);
      scale.set(width, length, length);
      leaves.setMatrixAt(i, matrix.compose(place, rotation, scale));

      const above = leaf.y * em;
      euler.set(0, leaf.yaw, 0);
      rotation.setFromEuler(euler);
      place.set(leaf.x * em + shadowRun.x * above, 0.2, leaf.z * em + shadowRun.y * above);
      const spread = 1 + above / Math.max(length, 1);
      scale.set(width * Math.max(0.25, Math.abs(Math.cos(leaf.flip))) * spread, 1, length * spread);
      shadows.setMatrixAt(i, matrix.compose(place, rotation, scale));
      shadeAttr.setX(i, Math.min(1, above / (length * 1.5)));
    });
    leaves.instanceMatrix.needsUpdate = true;
    shadows.instanceMatrix.needsUpdate = true;
    shadeAttr.needsUpdate = true;
  };

  const layout = (width: number, view: number, nextEm: number): FloorBounds => {
    em = nextEm;
    leafPx = Math.min(LEAF_SIZE.max, Math.max(LEAF_SIZE.min, LEAF_SIZE.em * em));
    const far = Math.max(NEAR * 2, (view - leafPx * 0.35) / (em * Math.sin(FLOOR_PITCH)));
    const next: FloorBounds = { width: width / em, near: NEAR, far };
    if (states.length === 0) {
      states = scatterLeaves(LEAF_COUNT, SHAPES.length, next, LEAF_SIZE.em, random);
    } else {
      states.forEach(remapFloor(floor, next));
    }
    floor = next;
    leafUniforms.uReflectFall.value = REFLECT_FALL * leafPx;
    return next;
  };

  const step = (now: number, dt: number): void => {
    time = now;
    states.forEach((leaf) => stepLeaf(leaf, time, dt, floor, random));
  };

  const setAtlas = (texture: Texture, next: LeafAtlas): void => {
    atlas = next;
    const image = texture.image as { width?: number; height?: number } | undefined;
    atlasRatio = image?.width && image.height ? image.width / image.height : 2;
    leafUniforms.uAtlas.value = texture;
    describe();
    write();
    ready = true;
    shadows.visible = true;
    mirrors.visible = true;
  };

  const setLook = (next: LeafLook): void => {
    mirrorUniforms.uReflect.value = next.reflect;
    mirrorUniforms.uReflectTint.value = next.reflectTint;
    shadowUniforms.uStrength.value = next.shadow;
  };

  shadows.visible = false;
  mirrors.visible = false;

  const dispose = (): void => {
    leafGeometry.dispose();
    shadowGeometry.dispose();
    leafMaterial.dispose();
    mirrorMaterial.dispose();
    (shadows.material as ShaderMaterial).dispose();
    leaves.dispose();
    mirrors.dispose();
    shadows.dispose();
  };

  return {
    leaves,
    mirrors,
    shadows,
    share: leafUniforms,
    layout,
    describe,
    write,
    step,
    ready: () => ready,
    setAtlas,
    setLook,
    dispose,
  };
}
