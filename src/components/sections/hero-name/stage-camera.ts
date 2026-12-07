import { OrthographicCamera } from "three";
import { floorCameraPose } from "@/lib/name-mark/stage";

export const STAGE_DISTANCE = 4000;

export function createStageCamera(): OrthographicCamera {
  return new OrthographicCamera(0, 1, 0, -1, 1, STAGE_DISTANCE * 2);
}

export function poseStageCamera(
  camera: OrthographicCamera,
  width: number,
  height: number,
  floorY: number,
  floorWorldY: number,
): void {
  const pose = floorCameraPose(floorY, floorWorldY, STAGE_DISTANCE);
  camera.left = 0;
  camera.right = width;
  camera.top = 0;
  camera.bottom = -height;
  camera.position.set(pose.x, pose.y, pose.z);
  camera.rotation.set(-pose.pitch, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}
