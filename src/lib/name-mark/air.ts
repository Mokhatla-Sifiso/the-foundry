import { pickMineral } from "./sand";
import { FLOOR_PITCH } from "./stage";
import { between, type Random } from "./wind";

export type AirLayer = "far" | "near";

export interface AirGrain {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  carry: number;
  phase: number;
  mineral: number;
  size: number;
}

export interface AirField {
  width: number;
  height: number;
  em: number;
  floor?: number;
}

export interface AirLayerSpec {
  density: number;
  max: number;
  min: number;
  carry: readonly [number, number];
  size: readonly [number, number];
  depth: readonly [number, number];
  alpha: number;
}

export interface AirPhysics {
  couple: number;
  settle: number;
  eddy: number;
  lift: number;
  reach: number;
  sink: number;
  ceiling: number;
  floorShare: number;
  margin: number;
  grip: number;
  drift: number;
  bounce: number;
  kick: number;
  slope: number;
}

export interface ObstacleProbe {
  distance: number;
  nx: number;
  ny: number;
  nz: number;
  ry: number;
  rz: number;
}

export interface AirObstacle {
  readonly reach: number;
  probe: (x: number, y: number, z: number, out: ObstacleProbe) => boolean;
}

export const AIR_LAYERS: Readonly<Record<AirLayer, AirLayerSpec>> = {
  far: {
    density: 0.0048,
    max: 8000,
    min: 300,
    carry: [0.5, 0.85],
    size: [0.55, 1.15],
    depth: [-1.6, 1.6],
    alpha: 0.72,
  },
  near: {
    density: 0.0007,
    max: 1400,
    min: 80,
    carry: [0.95, 1.3],
    size: [1, 1.9],
    depth: [2.2, 3.4],
    alpha: 0.9,
  },
};

export const AIR_PHYSICS: AirPhysics = {
  couple: 2.4,
  settle: 0.05,
  eddy: 0.45,
  lift: 0.11,
  reach: 0.5,
  sink: 0.22,
  ceiling: 0.08,
  floorShare: 0.12,
  margin: 0.06,
  grip: 9,
  drift: 2,
  bounce: 0.35,
  kick: 1,
  slope: Math.sin(FLOOR_PITCH),
};

export const AIR_SIZE_LEVELS = 3;

const TAU = Math.PI * 2;

export function lifted(field: AirField, z: number, lift: number, physics: AirPhysics): number {
  return Math.max(field.height * physics.ceiling, floorAt(field, z, physics) - lift);
}

export function airCount(field: AirField, layer: AirLayerSpec): number {
  const want = Math.round(field.width * field.height * layer.density);
  return Math.min(layer.max, Math.max(layer.min, want));
}

export function floorAt(field: AirField, z: number, physics: AirPhysics = AIR_PHYSICS): number {
  return Math.min(field.height, (field.floor ?? field.height) + z * physics.slope);
}

export function airHeight(
  field: AirField,
  random: Random,
  physics: AirPhysics = AIR_PHYSICS,
): number {
  const top = field.height * Math.min(physics.reach, 1 - physics.ceiling);
  if (random() < physics.floorShare) return random() * top;
  const scale = field.height * physics.lift;
  const span = 1 - Math.exp(-top / scale);
  return Math.min(top, -scale * Math.log(1 - random() * span));
}

export function airDepth(field: AirField, layer: AirLayerSpec, random: Random): number {
  return between(random, layer.depth) * field.em;
}

export function seedAir(
  count: number,
  field: AirField,
  layer: AirLayerSpec,
  random: Random,
  physics: AirPhysics = AIR_PHYSICS,
): AirGrain[] {
  return Array.from({ length: count }, () => {
    const z = airDepth(field, layer, random);
    return {
      x: random() * field.width,
      y: lifted(field, z, airHeight(field, random, physics), physics),
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      carry: between(random, layer.carry),
      phase: random() * TAU,
      mineral: pickMineral(random),
      size: Math.floor(random() ** 1.7 * AIR_SIZE_LEVELS),
    };
  });
}

export function sizeOf(grain: AirGrain, layer: AirLayerSpec): number {
  const t = AIR_SIZE_LEVELS > 1 ? grain.size / (AIR_SIZE_LEVELS - 1) : 0;
  return layer.size[0] + (layer.size[1] - layer.size[0]) * t;
}

export function rescaleAir(grains: AirGrain[], from: AirField, to: AirField): void {
  const sx = to.width / Math.max(1, from.width);
  const sy = to.height / Math.max(1, from.height);
  const sv = to.em / Math.max(1, from.em);
  grains.forEach((g) => {
    g.x *= sx;
    g.y *= sy;
    g.z *= sv;
    g.vx *= sv;
    g.vy *= sv;
    g.vz *= sv;
  });
}
