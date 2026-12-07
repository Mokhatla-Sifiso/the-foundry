import {
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearMipmapLinearFilter,
  Matrix4,
  NoBlending,
  NormalBlending,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  ShaderMaterial,
  Vector2,
  Vector3,
  type IUniform,
  type Texture,
} from "three";
import {
  SCRAP_PHYSICS,
  SCRAP_SPEC,
  emberGlow,
  scatterScraps,
  stepScrap,
  type Scrap,
} from "@/lib/name-mark/debris";
import { typesetNewsprint } from "@/lib/name-mark/newsprint";
import { NEWSPRINT } from "@/lib/name-mark/newsprint-layout";
import { bendCentre, lowestContact, scrapLane } from "@/lib/name-mark/scrap-shape";
import { between, type FloorBounds, type Random } from "@/lib/name-mark/wind";
import type { SceneTheme } from "./scene-light";
import {
  EMBER_GLOW_FRAGMENT,
  EMBER_GLOW_VERTEX,
  SCRAP_FRAGMENT,
  SCRAP_SHADOW_FRAGMENT,
  SCRAP_SHADOW_VERTEX,
  SCRAP_VERTEX,
} from "./scrap-shader";

export interface ScrapUniforms {
  uBuffer: IUniform<Vector2>;
  uEdge: IUniform<number>;
  uBottom: IUniform<number>;
  uKeyDir: IUniform<Vector3>;
  uKeyColor: IUniform<Color>;
  uFillDir: IUniform<Vector3>;
  uFillColor: IUniform<Color>;
  uSky: IUniform<Vector3>;
  uGround: IUniform<Vector3>;
  uReflect: IUniform<number>;
  uReflectTint: IUniform<Vector3>;
}

export interface ScrapField {
  body: InstancedMesh;
  mirror: InstancedMesh;
  shadows: InstancedMesh;
  glows: InstancedMesh;
  layout: (floor: FloorBounds, em: number) => void;
  advance: (dt: number, time: number) => void;
  setTheme: (theme: SceneTheme) => void;
  dispose: () => void;
}

interface ScrapLook {
  shadow: number;
  ember: number;
  glow: number;
}

export const SCRAP_FIELD = {
  count: 14,
  px: { min: 9, max: 40 },
  segments: 18,
  print: [0.07, 0.15] as const,
  crumple: [0.04, 0.12] as const,
  reach: [0.36, 0.47] as const,
  glow: 2.6,
  reflectFall: 0.6,
};

const LOOKS: Record<SceneTheme, ScrapLook> = {
  dark: { shadow: 0.35, ember: 1, glow: 0.42 },
  light: { shadow: 0.45, ember: 0.9, glow: 0.22 },
};
const GLOW_COLOR = new Vector3(1, 0.36, 0.08);
function printTexture(random: Random): Texture {
  const canvas = typeof document === "undefined" ? null : document.createElement("canvas");
  const context = canvas?.getContext("2d") ?? null;
  if (canvas && context) {
    canvas.width = NEWSPRINT.size;
    canvas.height = NEWSPRINT.size;
    typesetNewsprint(context, random);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = 8;
    return texture;
  }
  const [r, g, b] = NEWSPRINT.paper;
  const texture = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function blended(
  vertexShader: string,
  fragmentShader: string,
  uniforms: Record<string, IUniform>,
): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    premultipliedAlpha: true,
    blending: NormalBlending,
    depthTest: true,
    depthWrite: false,
    side: DoubleSide,
  });
}

export function createScrapField(shared: ScrapUniforms, random: Random): ScrapField {
  const count = SCRAP_FIELD.count;
  const print = printTexture(random);
  let look = LOOKS.dark;

  const geometry = new PlaneGeometry(1, 1, SCRAP_FIELD.segments, SCRAP_FIELD.segments).rotateX(
    -Math.PI / 2,
  );
  const front = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const back = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const shape = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const heat = new InstancedBufferAttribute(new Float32Array(count), 1);
  heat.setUsage(DynamicDrawUsage);
  geometry.setAttribute("aFront", front);
  geometry.setAttribute("aBack", back);
  geometry.setAttribute("aShape", shape);
  geometry.setAttribute("aHeat", heat);

  const uniforms = {
    ...shared,
    uPrint: { value: print },
    uMirror: { value: 0 },
    uReflectFall: { value: 1 },
    uTime: { value: 0 },
    uEmber: { value: look.ember },
  };
  const bodyMaterial = new ShaderMaterial({
    uniforms,
    vertexShader: SCRAP_VERTEX,
    fragmentShader: SCRAP_FRAGMENT,
    side: DoubleSide,
    blending: NoBlending,
    alphaToCoverage: true,
  });
  const mirrorMaterial = blended(SCRAP_VERTEX, SCRAP_FRAGMENT, {
    ...uniforms,
    uMirror: { value: 1 },
  });
  const body = new InstancedMesh(geometry, bodyMaterial, count);
  const mirror = new InstancedMesh(geometry, mirrorMaterial, count);
  mirror.instanceMatrix = body.instanceMatrix;
  body.frustumCulled = false;
  mirror.frustumCulled = false;

  const disc = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowGeometry = disc.clone();
  const shade = new InstancedBufferAttribute(new Float32Array(count), 1);
  shade.setUsage(DynamicDrawUsage);
  shadowGeometry.setAttribute("aShade", shade);
  const shadowUniforms = {
    uBuffer: shared.uBuffer,
    uEdge: shared.uEdge,
    uBottom: shared.uBottom,
    uStrength: { value: look.shadow },
  };
  const shadows = new InstancedMesh(
    shadowGeometry,
    blended(SCRAP_SHADOW_VERTEX, SCRAP_SHADOW_FRAGMENT, shadowUniforms),
    count,
  );
  shadows.frustumCulled = false;

  const glowGeometry = disc.clone();
  const glowAmount = new InstancedBufferAttribute(new Float32Array(count), 1);
  glowAmount.setUsage(DynamicDrawUsage);
  glowGeometry.setAttribute("aGlow", glowAmount);
  const glowUniforms = {
    uBuffer: shared.uBuffer,
    uEdge: shared.uEdge,
    uBottom: shared.uBottom,
    uGlowColor: { value: GLOW_COLOR },
    uGlow: { value: look.glow },
  };
  const glows = new InstancedMesh(
    glowGeometry,
    blended(EMBER_GLOW_VERTEX, EMBER_GLOW_FRAGMENT, glowUniforms),
    count,
  );
  glows.frustumCulled = false;

  let scraps: Scrap[] = [];
  let lane: FloorBounds = { width: 1, near: 0, far: 1 };
  let em = 1;

  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const flat = new Quaternion();
  const euler = new Euler(0, 0, 0, "YZX");
  const place = new Vector3();
  const scale = new Vector3();
  const corner = new Vector3();
  const pivot = new Matrix4();
  const up = new Vector3(0, 1, 0);
  const shadowRun = new Vector2(
    -shared.uKeyDir.value.x / shared.uKeyDir.value.y,
    -shared.uKeyDir.value.z / shared.uKeyDir.value.y,
  );

  const sizeOf = (scrap: Scrap): number =>
    Math.min(SCRAP_FIELD.px.max, Math.max(SCRAP_FIELD.px.min, scrap.size * em));

  const describe = (): void => {
    scraps.forEach((scrap, i) => {
      const w = between(random, SCRAP_FIELD.print);
      front.setXYZW(i, random() * (1 - w), random() * (1 - w), w, w);
      back.setXYZW(i, random() * (1 - w), random() * (1 - w), w, w);
      shape.setXYZW(
        i,
        scrap.curl,
        between(random, SCRAP_FIELD.crumple),
        scrap.seed,
        between(random, SCRAP_FIELD.reach),
      );
    });
    front.needsUpdate = true;
    back.needsUpdate = true;
    shape.needsUpdate = true;
  };

  const turn = (p: { x: number; y: number; z: number }): number =>
    corner.set(p.x, p.y, p.z).applyQuaternion(rotation).y;

  const write = (): void => {
    scraps.forEach((scrap, i) => {
      const size = sizeOf(scrap);
      const airborne = scrap.y > 0;
      const tilt = airborne ? Math.sin(scrap.phase + uniforms.uTime.value * 5) * 0.45 : 0;
      euler.set(tilt, scrap.yaw, scrap.roll);
      rotation.setFromEuler(euler);
      const above = scrap.y * em;
      const centre = bendCentre(scrap.curl);
      const lowest = lowestContact(scrap.curl, turn) - shape.getY(i) * 0.5;
      const lift = above - lowest * size;
      place.set(scrap.x * em, lift, scrap.z * em);
      scale.setScalar(size);
      matrix.compose(place, rotation, scale).multiply(pivot.makeTranslation(0, -centre, 0));
      body.setMatrixAt(i, matrix);

      flat.setFromAxisAngle(up, scrap.yaw);
      const spread = 1 + above / Math.max(size, 1);
      place.set(scrap.x * em + shadowRun.x * above, 0.3, scrap.z * em + shadowRun.y * above);
      scale.set(size * 0.85 * spread, 1, size * 0.7 * spread);
      shadows.setMatrixAt(i, matrix.compose(place, flat, scale));
      shade.setX(i, Math.min(1, above / (size * 1.5)));

      const reach = size * SCRAP_FIELD.glow;
      place.set(scrap.x * em, 0.4, scrap.z * em);
      scale.set(reach, 1, reach);
      glows.setMatrixAt(i, matrix.compose(place, flat, scale));
      glowAmount.setX(i, emberGlow(scrap, SCRAP_PHYSICS) * Math.exp(-above / Math.max(size, 1)));
      heat.setX(i, emberGlow(scrap, SCRAP_PHYSICS));
    });
    body.instanceMatrix.needsUpdate = true;
    shadows.instanceMatrix.needsUpdate = true;
    glows.instanceMatrix.needsUpdate = true;
    shade.needsUpdate = true;
    glowAmount.needsUpdate = true;
    heat.needsUpdate = true;
  };

  const layout = (floor: FloorBounds, nextEm: number): void => {
    const next = scrapLane(floor);
    em = Math.max(1, nextEm);
    if (scraps.length === 0) {
      scraps = scatterScraps(count, next, random);
      describe();
    } else {
      const sx = next.width / Math.max(1e-6, lane.width);
      const sz = (next.far - next.near) / Math.max(1e-6, lane.far - lane.near);
      scraps.forEach((scrap) => {
        scrap.x *= sx;
        scrap.z = next.near + (scrap.z - lane.near) * sz;
      });
    }
    lane = next;
    const typical = ((SCRAP_SPEC.size[0] + SCRAP_SPEC.size[1]) / 2) * em;
    uniforms.uReflectFall.value =
      SCRAP_FIELD.reflectFall * Math.min(SCRAP_FIELD.px.max, Math.max(SCRAP_FIELD.px.min, typical));
    write();
  };

  const advance = (dt: number, time: number): void => {
    uniforms.uTime.value = time;
    scraps.forEach((scrap) => stepScrap(scrap, time, dt, lane, random));
    write();
  };

  const setTheme = (theme: SceneTheme): void => {
    look = LOOKS[theme];
    uniforms.uEmber.value = look.ember;
    shadowUniforms.uStrength.value = look.shadow;
    glowUniforms.uGlow.value = look.glow;
  };

  const dispose = (): void => {
    geometry.dispose();
    disc.dispose();
    shadowGeometry.dispose();
    glowGeometry.dispose();
    bodyMaterial.dispose();
    mirrorMaterial.dispose();
    (shadows.material as ShaderMaterial).dispose();
    (glows.material as ShaderMaterial).dispose();
    print.dispose();
    body.dispose();
    mirror.dispose();
    shadows.dispose();
    glows.dispose();
  };

  return { body, mirror, shadows, glows, layout, advance, setTheme, dispose };
}
