import { Scene, Vector2, Vector3, type Texture, type WebGLRenderer } from "three";
import type { LeafAtlas } from "@/lib/name-mark/leaf-atlas";
import { createRandom } from "@/lib/name-mark/wind";
import type { GroundFades } from "./ground-common";
import { createLeafField, type LeafLook } from "./leaf-field";
import { createSandField, type SandLook } from "./sand-field";
import { createScrapField } from "./scrap-field";
import type { SceneTheme } from "./scene-light";
import { createStageCamera, poseStageCamera } from "./stage-camera";

export interface GroundFrame {
  width: number;
  height: number;
  dpr: number;
  fontPx: number;
  floorY: number;
  floorView: number;
}

export interface GroundLayer {
  layout: (frame: GroundFrame) => void;
  advance: (dt: number) => void;
  render: (renderer: WebGLRenderer) => void;
  setAtlas: (texture: Texture, atlas: LeafAtlas) => void;
  setTheme: (theme: SceneTheme) => void;
  dispose: () => void;
}

type GroundLook = LeafLook & SandLook;

const EDGE = 0.35;
const BOTTOM = 0.15;
const LOOKS: Record<SceneTheme, GroundLook> = {
  dark: {
    reflect: 0.42,
    reflectTint: new Vector3(0.78, 0.9, 1),
    shadow: 0.35,
    sandLight: new Vector3(0.62, 0.62, 0.64),
    sand: 0.85,
  },
  light: {
    reflect: 0.3,
    reflectTint: new Vector3(0.94, 0.91, 0.87),
    shadow: 0.45,
    sandLight: new Vector3(1, 1, 1),
    sand: 0.95,
  },
};

export function createGroundLayer(seed = 20261206): GroundLayer {
  const random = createRandom(seed);
  const camera = createStageCamera();
  const buffer = new Vector2(1, 1);
  const fades: GroundFades = {
    uBuffer: { value: buffer },
    uEdge: { value: 1 },
    uBottom: { value: 1 },
  };

  const leaves = createLeafField(fades, LOOKS.dark, random);
  const sand = createSandField(fades, leaves.share, LOOKS.dark, random);
  const scraps = createScrapField(
    {
      ...fades,
      uKeyDir: leaves.share.uKeyDir,
      uKeyColor: leaves.share.uKeyColor,
      uFillDir: leaves.share.uFillDir,
      uFillColor: leaves.share.uFillColor,
      uSky: leaves.share.uSky,
      uGround: leaves.share.uGround,
      uReflect: leaves.share.uReflect,
      uReflectTint: leaves.share.uReflectTint,
    },
    createRandom(seed + 1),
  );

  const under = new Scene();
  under.add(leaves.mirrors, scraps.mirror, sand.mirror);
  const floorScene = new Scene();
  floorScene.add(leaves.shadows, scraps.shadows, scraps.glows);
  const leafScene = new Scene();
  leafScene.add(leaves.leaves);
  const scrapScene = new Scene();
  scrapScene.add(scraps.body);
  const sandScene = new Scene();
  sandScene.add(sand.sand);

  let time = 0;
  let seeded = false;

  const layout = (frame: GroundFrame): void => {
    const width = Math.max(1, frame.width);
    const height = Math.max(1, frame.height);
    const em = frame.fontPx;

    poseStageCamera(camera, width, height, frame.floorY, 0);

    const view = Math.max(0, Math.min(frame.floorView, height - frame.floorY));
    const pixel = frame.dpr;
    const floor = leaves.layout(width, view, em);
    sand.layout(width, view, em, pixel);
    if (!seeded) {
      leaves.describe();
      sand.describe();
      seeded = true;
    }
    scraps.layout(floor, em);

    buffer.set(Math.round(width * pixel), Math.round(height * pixel));
    fades.uEdge.value = EDGE * em * pixel;
    fades.uBottom.value = BOTTOM * em * pixel;
    leaves.write();
    sand.write();
  };

  const advance = (dt: number): void => {
    const step = Math.min(dt, 1 / 20);
    time += step;
    leaves.step(time, step);
    sand.step(time, step);
    scraps.advance(step, time);
    leaves.write();
    sand.write();
  };

  const render = (renderer: WebGLRenderer): void => {
    renderer.render(under, camera);
    renderer.render(floorScene, camera);
    if (leaves.ready()) renderer.render(leafScene, camera);
    renderer.render(scrapScene, camera);
    renderer.render(sandScene, camera);
  };

  const setTheme = (theme: SceneTheme): void => {
    const look = LOOKS[theme];
    leaves.setLook(look);
    sand.setLook(look);
    scraps.setTheme(theme);
  };

  const dispose = (): void => {
    leaves.dispose();
    sand.dispose();
    scraps.dispose();
  };

  return { layout, advance, render, setAtlas: leaves.setAtlas, setTheme, dispose };
}
