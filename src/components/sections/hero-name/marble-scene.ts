import {
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  SRGBColorSpace,
  Scene,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Texture,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { GlyphSet } from "@/lib/name-mark/font";
import { taperPoint, type DoorSpec, type LetterPlacement } from "@/lib/name-mark/layout";
import { isLeafAtlas } from "@/lib/name-mark/leaf-atlas";
import { planPieces } from "@/lib/name-mark/pieces";
import { createFloorMirror, type MirrorLook } from "./floor-mirror";
import { createFloorShadows, type ShadowLook } from "./floor-shadows";
import { createGroundLayer } from "./ground-layer";
import { glyphGeometry, hingeOf } from "./letter-geometry";
import { createPieceField } from "./marble-pieces";
import { FILL, KEY, type SceneLight, type SceneTheme } from "./scene-light";
import { createStageCamera, poseStageCamera } from "./stage-camera";
import { FINISH, stoneMaterial, stoneUniforms, type LetterUniforms } from "./stone-material";

export interface MarbleFrame {
  width: number;
  height: number;
  dpr: number;
  fontPx: number;
  floorView: number;
  letters: ReadonlyArray<LetterPlacement>;
}

export interface MarbleScene {
  layout: (frame: MarbleFrame) => void;
  advance: (dt: number) => void;
  draw: () => void;
  setTheme: (theme: SceneTheme) => void;
  loadLeaves: (manifestUrl: string) => Promise<void>;
  dispose: () => void;
}

interface Letter {
  char: string;
  group: Group;
  mesh: Mesh;
  uniforms: LetterUniforms;
}

interface LightRig {
  light: DirectionalLight;
  spec: SceneLight;
}

type FloorLook = MirrorLook & ShadowLook;

const LIGHT_REACH = 1000;
const SOLID_FREQUENCY = 2.4;
const PIECE_HEIGHT_SCALE = 4;
const SHADOW = { mapSize: 2048, radius: 6, bias: -0.0006, normalBias: 3 };
const FLOOR_LOOKS: Record<SceneTheme, FloorLook> = {
  dark: {
    tint: new Vector3(0.78, 0.9, 1),
    sheen: 0.16,
    frost: 0.12,
    haze: 0.06,
    crack: 0.08,
    sheenColor: new Vector3(0.82, 0.92, 1),
    keyShadow: 0.5,
    contact: 0.75,
  },
  light: {
    tint: new Vector3(0.95, 0.92, 0.88),
    sheen: 0.14,
    frost: 0.08,
    haze: 0.04,
    crack: 0.08,
    sheenColor: new Vector3(0.86, 0.83, 0.78),
    keyShadow: 0.3,
    contact: 0.62,
  },
};

function directional(spec: SceneLight): DirectionalLight {
  const d = new DirectionalLight(spec.color, spec.intensity);
  d.position.copy(spec.direction).normalize();
  return d;
}

export function createMarbleScene(
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  font: GlyphSet,
  chars: ReadonlyArray<string>,
  spec: DoorSpec,
): MarbleScene {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment: Texture = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  scene.environment = environment;
  scene.environmentIntensity = FINISH.envIntensity;

  const key = directional(KEY);
  key.castShadow = true;
  key.shadow.mapSize.set(SHADOW.mapSize, SHADOW.mapSize);
  key.shadow.radius = SHADOW.radius;
  key.shadow.bias = SHADOW.bias;
  key.shadow.normalBias = SHADOW.normalBias;
  const fill = directional(FILL);
  scene.add(key, fill, key.target, fill.target);
  const rigs: LightRig[] = [
    { light: key, spec: KEY },
    { light: fill, spec: FILL },
  ];

  const camera = createStageCamera();
  const root = new Group();
  scene.add(root);

  const stone = stoneUniforms();
  const geometries = new Map<string, BufferGeometry>();
  const letters: Letter[] = chars.flatMap((char) => {
    const glyph = font.glyphs[char];
    if (!glyph) return [];
    let geometry = geometries.get(char);
    if (!geometry) {
      geometry = glyphGeometry(glyph, char, font, spec);
      geometries.set(char, geometry);
    }
    const uniforms: LetterUniforms = {
      ...stone,
      uSolidOffset: { value: new Vector3() },
      uSolidScale: { value: SOLID_FREQUENCY / font.unitsPerEm },
      uHeightScale: { value: 1 / font.unitsPerEm },
      uHeightBase: { value: 0 },
    };
    const mesh = new Mesh(geometry, stoneMaterial(uniforms, "marble-letter"));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const group = new Group();
    group.add(mesh);
    root.add(group);
    return [{ char, group, mesh, uniforms }];
  });

  const pieceUniforms: LetterUniforms = {
    ...stone,
    uSolidOffset: { value: new Vector3() },
    uSolidScale: { value: 1 },
    uHeightScale: { value: 1 },
    uHeightBase: { value: 0 },
  };
  const pieceMaterial = stoneMaterial(pieceUniforms, "marble-piece");
  const pieces = createPieceField(
    root,
    pieceMaterial,
    planPieces(
      letters.map((l) => l.char),
      font.unitsPerEm,
    ),
  );

  const shadows = createFloorShadows(renderer, scene, FLOOR_LOOKS.dark);

  const depthOnly = new MeshBasicMaterial({ colorWrite: false });
  const textures: Texture[] = [];

  const mirror = createFloorMirror(FLOOR_LOOKS.dark);

  const ground = createGroundLayer();
  let last: MarbleFrame | null = null;
  let floorWorld = 0;
  let look = FLOOR_LOOKS.dark;
  const probe = new Vector3();

  const placeLights = (width: number, height: number, mirrored: boolean): void => {
    rigs.forEach(({ light, spec: rig }) => {
      light.target.position.set(width / 2, -height / 2, 0);
      light.position
        .copy(light.target.position)
        .addScaledVector(rig.direction.clone().normalize(), LIGHT_REACH);
      if (mirrored) {
        light.position.y = 2 * floorWorld - light.position.y;
        light.target.position.y = 2 * floorWorld - light.target.position.y;
      }
    });
  };

  const setMirrored = (mirrored: boolean, width: number, height: number): void => {
    root.scale.y = mirrored ? -1 : 1;
    root.position.y = mirrored ? 2 * floorWorld : 0;
    shadows.setVisible(!mirrored);
    placeLights(width, height, mirrored);
  };

  const writeContacts = (frame: MarbleFrame, height: number): void => {
    const points: Vector2[] = [];
    const { bufferSize } = mirror;
    letters.forEach((letter, i) => {
      const place = frame.letters[i];
      const glyph = font.glyphs[letter.char];
      if (!place || !glyph) return;
      const hinge = hingeOf(glyph, spec);
      const ends = [glyph.bounds[0], glyph.bounds[2]].map((x) =>
        taperPoint({ x, y: 0, z: 0 }, hinge, spec, font.unitsPerEm),
      );
      ends.forEach((end) => {
        probe.set(end.x, end.y, end.z);
        letter.mesh.localToWorld(probe);
        probe.project(camera);
        points.push(
          new Vector2((probe.x * 0.5 + 0.5) * bufferSize.x, (probe.y * 0.5 + 0.5) * bufferSize.y),
        );
      });
    });
    points.sort((a, b) => a.x - b.x);
    mirror.setContacts(points, height);
  };

  const layout = (frame: MarbleFrame): void => {
    last = frame;
    const width = Math.max(1, frame.width);
    const height = Math.max(1, frame.height);
    const fontPx = frame.fontPx;
    const floorLine = frame.letters[0]?.baseline ?? height;
    floorWorld = -floorLine;
    renderer.setPixelRatio(frame.dpr);
    renderer.setSize(width, height, false);
    poseStageCamera(camera, width, height, floorLine, floorWorld);

    const reach = Math.hypot(width, height) / 2 + fontPx;
    const shadowCamera = key.shadow.camera;
    shadowCamera.left = -reach;
    shadowCamera.right = reach;
    shadowCamera.top = reach;
    shadowCamera.bottom = -reach;
    shadowCamera.near = 1;
    shadowCamera.far = LIGHT_REACH * 2 + reach;
    shadowCamera.updateProjectionMatrix();

    letters.forEach((letter, i) => {
      const place = frame.letters[i];
      letter.group.visible = Boolean(place);
      if (!place) return;
      letter.group.position.set(place.hingeX, -place.baseline, 0);
      letter.group.rotation.set(0, place.rotation, 0);
      letter.mesh.scale.setScalar(place.scale);
      letter.mesh.position.set(-place.hingeUnits * place.scale, 0, 0);
      letter.uniforms.uSolidOffset.value.set(place.textureOffset, 0, 0);
    });
    setMirrored(false, width, height);
    scene.updateMatrixWorld(true);
    pieceUniforms.uSolidScale.value = SOLID_FREQUENCY / fontPx;
    pieceUniforms.uHeightScale.value = PIECE_HEIGHT_SCALE / fontPx;
    pieceUniforms.uHeightBase.value = floorWorld;
    pieces.place(
      (index, x) => {
        const letter = letters[index];
        const glyph = letter ? font.glyphs[letter.char] : undefined;
        if (!letter || !glyph || !frame.letters[index]) return null;
        const foot = taperPoint({ x, y: 0, z: 0 }, hingeOf(glyph, spec), spec, font.unitsPerEm);
        probe.set(foot.x, foot.y, foot.z);
        letter.mesh.localToWorld(probe);
        return { x: probe.x, z: probe.z };
      },
      fontPx,
      floorWorld,
    );

    shadows.layout(width, fontPx, floorWorld, look);
    mirror.resize(renderer, height, floorLine, fontPx);
    writeContacts(frame, height);

    shadows.render();

    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(mirror.target);
    renderer.render(scene, camera);

    setMirrored(true, width, height);
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(mirror.mirrorTarget);
    renderer.render(scene, camera);
    setMirrored(false, width, height);
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(null);

    ground.layout({
      width,
      height,
      dpr: frame.dpr,
      fontPx,
      floorY: floorLine,
      floorView: frame.floorView,
    });
  };

  const draw = (): void => {
    if (!last) return;
    renderer.autoClear = true;
    mirror.draw(renderer);
    renderer.autoClear = false;
    shadows.setVisible(false);
    scene.overrideMaterial = depthOnly;
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    shadows.setVisible(true);
    ground.render(renderer);
    renderer.autoClear = true;
  };

  const setTheme = (theme: SceneTheme): void => {
    look = FLOOR_LOOKS[theme];
    mirror.setLook(look);
    ground.setTheme(theme);
    if (last) layout(last);
  };

  const loadLeaves = async (manifestUrl: string): Promise<void> => {
    const response = await fetch(manifestUrl);
    if (!response.ok) throw new Error(`leaf atlas manifest ${response.status}`);
    const manifest: unknown = await response.json();
    if (!isLeafAtlas(manifest)) throw new Error("leaf atlas manifest is malformed");
    const texture = await new TextureLoader().loadAsync(manifest.image);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    textures.push(texture);
    ground.setAtlas(texture, manifest);
  };

  const dispose = (): void => {
    letters.forEach((l) => {
      const material = l.mesh.material;
      if (!Array.isArray(material)) material.dispose();
    });
    geometries.forEach((g) => g.dispose());
    pieces.dispose();
    pieceMaterial.dispose();
    shadows.dispose();
    depthOnly.dispose();
    mirror.dispose();
    ground.dispose();
    textures.forEach((t) => t.dispose());
    environment.dispose();
    renderer.dispose();
  };

  const advance = (dt: number): void => ground.advance(dt);

  return { layout, advance, draw, setTheme, loadLeaves, dispose };
}
