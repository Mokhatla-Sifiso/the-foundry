import { Vector3 } from "three";

export type SceneTheme = "light" | "dark";

export interface SceneLight {
  color: string;
  intensity: number;
  direction: Vector3;
}

export const KEY: SceneLight = {
  color: "#ffffff",
  intensity: 3.2,
  direction: new Vector3(-0.8, 0.55, 0.35),
};

export const FILL: SceneLight = {
  color: "#dfe7ee",
  intensity: 0.35,
  direction: new Vector3(0.6, 0.2, 0.8),
};
