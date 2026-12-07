import {
  HalfFloatType,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type IUniform,
  type Vector3,
  type WebGLRenderer,
} from "three";
import { FLOOR_CONTACTS, FLOOR_FRAGMENT, SCENE_COPY_FRAGMENT, SCREEN_VERTEX } from "./floor-shader";

export interface MirrorLook {
  tint: Vector3;
  sheen: number;
  frost: number;
  haze: number;
  crack: number;
  sheenColor: Vector3;
}

export interface FloorMirror {
  target: WebGLRenderTarget;
  mirrorTarget: WebGLRenderTarget;
  bufferSize: Vector2;
  resize: (renderer: WebGLRenderer, height: number, floorLine: number, fontPx: number) => void;
  setContacts: (points: ReadonlyArray<Vector2>, height: number) => void;
  draw: (renderer: WebGLRenderer) => void;
  setLook: (look: MirrorLook) => void;
  dispose: () => void;
}

export const FLOOR = {
  strength: 0.85,
  falloff: 0.28,
  blurBase: 0.002,
  blurGrow: 0.14,
  ripple: 0.014,
  edge: 0.35,
  bottom: 0.15,
  behind: 0.32,
};
const SCENE_SAMPLES = 4;

function screenMaterial(
  fragmentShader: string,
  uniforms: Record<string, IUniform>,
): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    vertexShader: SCREEN_VERTEX,
    fragmentShader,
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  });
}

export function createFloorMirror(look: MirrorLook): FloorMirror {
  const screen = new PlaneGeometry(2, 2);
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: SCENE_SAMPLES });
  const mirrorTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const bufferSize = new Vector2(1, 1);
  const contacts = Array.from({ length: FLOOR_CONTACTS }, () => new Vector2());
  const floorUniforms = {
    uScene: { value: mirrorTarget.texture },
    uSize: { value: bufferSize },
    uFloor: { value: -1 },
    uEm: { value: 1 },
    uContact: { value: contacts },
    uContactCount: { value: 0 },
    uBehind: { value: FLOOR.behind },
    uStrength: { value: FLOOR.strength },
    uFalloff: { value: FLOOR.falloff },
    uBlurBase: { value: FLOOR.blurBase },
    uBlurGrow: { value: FLOOR.blurGrow },
    uRipple: { value: FLOOR.ripple },
    uTint: { value: look.tint },
    uSheen: { value: look.sheen },
    uFrost: { value: look.frost },
    uSheenColor: { value: look.sheenColor },
    uEdge: { value: FLOOR.edge },
    uBottom: { value: FLOOR.bottom },
    uHaze: { value: look.haze },
    uCrack: { value: look.crack },
  };
  const floorMaterial = screenMaterial(FLOOR_FRAGMENT, floorUniforms);
  const copyMaterial = screenMaterial(SCENE_COPY_FRAGMENT, {
    uScene: { value: target.texture },
    uSize: { value: bufferSize },
  });
  const floorMesh = new Mesh(screen, floorMaterial);
  const copyMesh = new Mesh(screen, copyMaterial);
  floorMesh.renderOrder = 0;
  copyMesh.renderOrder = 1;
  floorMesh.frustumCulled = false;
  copyMesh.frustumCulled = false;
  const composite = new Scene();
  composite.add(floorMesh, copyMesh);
  const screenCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const resize = (
    renderer: WebGLRenderer,
    height: number,
    floorLine: number,
    fontPx: number,
  ): void => {
    renderer.getDrawingBufferSize(bufferSize);
    [target, mirrorTarget].forEach((t) => {
      if (t.width !== bufferSize.x || t.height !== bufferSize.y)
        t.setSize(bufferSize.x, bufferSize.y);
    });
    const scaleY = bufferSize.y / height;
    floorUniforms.uFloor.value = bufferSize.y - floorLine * scaleY;
    floorUniforms.uEm.value = fontPx * scaleY;
  };

  const setContacts = (points: ReadonlyArray<Vector2>, height: number): void => {
    const count = Math.min(points.length, FLOOR_CONTACTS);
    for (let i = 0; i < count; i++) contacts[i].copy(points[i]);
    floorUniforms.uContactCount.value = count;
    if (count === 0) floorUniforms.uFloor.value = bufferSize.y - height;
  };

  const draw = (renderer: WebGLRenderer): void => {
    renderer.render(composite, screenCamera);
  };

  const setLook = (next: MirrorLook): void => {
    floorUniforms.uTint.value = next.tint;
    floorUniforms.uSheen.value = next.sheen;
    floorUniforms.uFrost.value = next.frost;
    floorUniforms.uHaze.value = next.haze;
    floorUniforms.uCrack.value = next.crack;
    floorUniforms.uSheenColor.value = next.sheenColor;
  };

  const dispose = (): void => {
    floorMaterial.dispose();
    copyMaterial.dispose();
    screen.dispose();
    target.dispose();
    mirrorTarget.dispose();
  };

  return { target, mirrorTarget, bufferSize, resize, setContacts, draw, setLook, dispose };
}
