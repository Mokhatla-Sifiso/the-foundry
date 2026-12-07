import {
  DoubleSide,
  NormalBlending,
  ShaderMaterial,
  type IUniform,
  type Vector2,
  type Vector3,
} from "three";
import type { FloorBounds } from "@/lib/name-mark/wind";

export interface GroundFades {
  uBuffer: IUniform<Vector2>;
  uEdge: IUniform<number>;
  uBottom: IUniform<number>;
}

export interface GroundReflection {
  uReflect: IUniform<number>;
  uReflectFall: IUniform<number>;
  uReflectTint: IUniform<Vector3>;
}

export function blendedMaterial(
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

export function remapFloor(
  from: FloorBounds,
  to: FloorBounds,
): (p: { x: number; z: number }) => void {
  const sx = to.width / from.width;
  const sz = (to.far - to.near) / Math.max(1e-6, from.far - from.near);
  return (p) => {
    p.x *= sx;
    p.z = to.near + (p.z - from.near) * sz;
  };
}
