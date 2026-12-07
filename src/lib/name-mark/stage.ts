import type { Point } from "./layout";

export const FLOOR_PITCH = (24 * Math.PI) / 180;

export interface CameraPose {
  x: number;
  y: number;
  z: number;
  pitch: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
  depth: number;
}

export function floorCameraPose(
  floorY: number,
  floorWorldY: number,
  distance: number,
  pitch: number = FLOOR_PITCH,
): CameraPose {
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  return {
    x: 0,
    y: floorWorldY + floorY * c + distance * s,
    z: distance * c - floorY * s,
    pitch,
  };
}

export function toScreen(point: Point, pose: CameraPose): ScreenPoint {
  const c = Math.cos(pose.pitch);
  const s = Math.sin(pose.pitch);
  const dy = point.y - pose.y;
  const dz = point.z - pose.z;
  return {
    x: point.x - pose.x,
    y: -(c * dy - s * dz),
    depth: -(s * dy + c * dz),
  };
}
