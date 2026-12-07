import { WIND, between, windAt, type FloorBounds, type Random, type WindSpec } from "./wind";

export interface SandGrain {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  threshold: number;
  fine: boolean;
  phase: number;
}

export interface SandPhysics {
  gravity: number;
  lift: number;
  launch: readonly [number, number];
  fineLaunch: readonly [number, number];
  threshold: readonly [number, number];
  fineThreshold: readonly [number, number];
  fineShare: number;
  couple: number;
  fineCouple: number;
  profile: number;
  rebound: number;
  restitution: number;
  creep: number;
  settle: number;
  turbulence: number;
  ceiling: number;
  wander: number;
  lag: number;
}

export const SAND_PHYSICS: SandPhysics = {
  gravity: 19.6,
  lift: 7,
  launch: [0.45, 1.35],
  fineLaunch: [0.25, 0.7],
  threshold: [0.5, 1.05],
  fineThreshold: [0.17, 0.55],
  fineShare: 0.18,
  couple: 14,
  fineCouple: 28,
  profile: 0.08,
  rebound: 0.5,
  restitution: 0.5,
  creep: 0.3,
  settle: 0.05,
  turbulence: 0.9,
  ceiling: 0.3,
  wander: 0.35,
  lag: 0.9,
};

export interface SandMineral {
  share: number;
  rgb: readonly [number, number, number];
}

export const SAND_MINERALS: ReadonlyArray<SandMineral> = [
  { share: 0.42, rgb: [0.8, 0.74, 0.63] },
  { share: 0.17, rgb: [0.75, 0.62, 0.52] },
  { share: 0.18, rgb: [0.33, 0.31, 0.29] },
  { share: 0.12, rgb: [0.9, 0.88, 0.84] },
  { share: 0.11, rgb: [0.6, 0.44, 0.3] },
];

export function pickMineral(random: Random): number {
  let pick = random();
  for (let i = 0; i < SAND_MINERALS.length; i++) {
    pick -= SAND_MINERALS[i].share;
    if (pick <= 0) return i;
  }
  return 0;
}

const TAU = Math.PI * 2;
const REST_SPEED = 0.12;

function lattice(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const top = lattice(ix, iz) + (lattice(ix + 1, iz) - lattice(ix, iz)) * ux;
  const bottom = lattice(ix, iz + 1) + (lattice(ix + 1, iz + 1) - lattice(ix, iz + 1)) * ux;
  return top + (bottom - top) * uz;
}

export function sandDensity(x: number, z: number): number {
  const streak = valueNoise(x * 1.3, z * 7) * 0.7 + valueNoise(x * 3.1 + 17, z * 16 + 5) * 0.3;
  const t = Math.min(1, Math.max(0, (streak - 0.3) / 0.45));
  return 0.15 + 0.85 * t * t * (3 - 2 * t);
}

export function windProfile(wind: number, height: number, profile: number): number {
  const reach = Math.sqrt(Math.max(0, height) / profile);
  return wind * Math.min(1, 0.3 + 0.7 * reach);
}

export function scatterSand(
  count: number,
  floor: FloorBounds,
  random: Random,
  physics: SandPhysics = SAND_PHYSICS,
): SandGrain[] {
  const grains: SandGrain[] = [];
  const depth = floor.far - floor.near;
  for (let tries = 0; grains.length < count && tries < count * 40; tries++) {
    const x = random() * floor.width;
    const z = floor.near + depth * random();
    if (random() > sandDensity(x, z)) continue;
    const fine = random() < physics.fineShare;
    grains.push({
      x,
      y: 0,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      threshold: between(random, fine ? physics.fineThreshold : physics.threshold),
      fine,
      phase: random() * TAU,
    });
  }
  return grains;
}

export function isResting(grain: SandGrain): boolean {
  return grain.y <= 0 && grain.vy === 0;
}

function launch(
  grain: SandGrain,
  wind: number,
  dt: number,
  random: Random,
  physics: SandPhysics,
): void {
  const excess = wind - grain.threshold;
  if (excess > 0 && random() < physics.lift * (excess / grain.threshold) * dt) {
    const speed = between(random, grain.fine ? physics.fineLaunch : physics.launch);
    grain.vy = speed * Math.min(1.5, 0.6 + excess);
    grain.vx = wind * 0.3;
    grain.vz = (random() - 0.5) * physics.wander;
    return;
  }
  const push = wind - grain.threshold * 0.8;
  grain.vx = !grain.fine && push > 0 ? push * physics.creep : 0;
  grain.vz = 0;
}

function carry(grain: SandGrain, wind: number, t: number, dt: number, physics: SandPhysics): void {
  const air = windProfile(wind, grain.y, physics.profile);
  const couple = grain.fine ? physics.fineCouple : physics.couple;
  grain.vx += (air - grain.vx) * Math.min(1, couple * dt);
  if (grain.fine) {
    const eddy =
      Math.sin(t * 2.3 + grain.phase) * 0.6 + Math.sin(t * 5.7 + grain.phase * 1.7) * 0.4;
    grain.vy += (-physics.settle - grain.vy) * Math.min(1, 6 * dt);
    grain.vy += eddy * physics.turbulence * wind * dt;
  } else {
    grain.vy -= physics.gravity * dt;
  }
}

function land(grain: SandGrain, random: Random, physics: SandPhysics): void {
  const bounce = -grain.vy * physics.restitution;
  grain.y = 0;
  if (!grain.fine && bounce > REST_SPEED && random() < physics.rebound) {
    grain.vy = bounce;
    grain.vx *= 0.7;
    return;
  }
  grain.vx = 0;
  grain.vy = 0;
  grain.vz = 0;
}

export function stepSand(
  grain: SandGrain,
  t: number,
  dt: number,
  floor: FloorBounds,
  random: Random,
  spec: WindSpec = WIND,
  physics: SandPhysics = SAND_PHYSICS,
): void {
  const wind = windAt(spec, grain.x, t - physics.lag);
  if (isResting(grain)) launch(grain, wind, dt, random, physics);
  if (!isResting(grain)) carry(grain, wind, t, dt, physics);

  grain.x += grain.vx * dt;
  grain.y += grain.vy * dt;
  grain.z += grain.vz * dt;
  grain.vz *= Math.exp(-3 * dt);

  if (grain.y > physics.ceiling) {
    grain.y = physics.ceiling;
    grain.vy = Math.min(0, grain.vy);
  }
  if (grain.y < 0 || (grain.y === 0 && grain.vy < 0)) land(grain, random, physics);
  if (grain.z < floor.near || grain.z > floor.far) {
    grain.z = Math.min(floor.far, Math.max(floor.near, grain.z));
    grain.vz = 0;
  }
  if (grain.x > floor.width) grain.x -= floor.width;
}
