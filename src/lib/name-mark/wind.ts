export type Random = () => number;

export interface GustWave {
  period: number;
  phase: number;
  weight: number;
}

export interface WindSpec {
  base: number;
  gust: number;
  front: number;
  waves: ReadonlyArray<GustWave>;
}

export interface LeafState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  spin: number;
  flip: number;
  flipRate: number;
  size: number;
  grip: number;
  drag: number;
  kind: number;
  phase: number;
}

export interface FloorBounds {
  width: number;
  near: number;
  far: number;
}

export interface LeafPhysics {
  gravity: number;
  fall: number;
  airDrag: number;
  friction: number;
  hopRate: number;
  hopSpeed: readonly [number, number];
  flipRate: readonly [number, number];
  settle: number;
  wobble: number;
  wander: number;
}

export const WIND: WindSpec = {
  base: 0.2,
  gust: 1.25,
  front: 3.2,
  waves: [
    { period: 9.7, phase: 0, weight: 0.55 },
    { period: 14.3, phase: 2.1, weight: 0.3 },
    { period: 5.9, phase: 4.4, weight: 0.15 },
  ],
};

export const LEAF_PHYSICS: LeafPhysics = {
  gravity: 19.6,
  fall: 2.6,
  airDrag: 3.4,
  friction: 0.8,
  hopRate: 0.9,
  hopSpeed: [0.7, 1.7],
  flipRate: [5, 11],
  settle: 9,
  wobble: 1.6,
  wander: 0.35,
};

const TAU = Math.PI * 2;

export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function between(random: Random, range: readonly [number, number]): number {
  return range[0] + (range[1] - range[0]) * random();
}

export function gustAt(spec: WindSpec, x: number, t: number): number {
  const s = t - x / spec.front;
  const total = spec.waves.reduce((sum, wave) => {
    const crest = Math.max(0, Math.sin((TAU * s) / wave.period + wave.phase));
    return sum + wave.weight * crest ** 4;
  }, 0);
  return Math.min(1, total);
}

export function windAt(spec: WindSpec, x: number, t: number): number {
  return spec.base + spec.gust * gustAt(spec, x, t);
}

export function scatterLeaves(
  count: number,
  kinds: number,
  floor: FloorBounds,
  size: number,
  random: Random,
): LeafState[] {
  return Array.from({ length: count }, (_, i) => {
    const kind = i % Math.max(1, kinds);
    const crumpled = kinds > 6 && kind === 6;
    const fragment = kinds > 7 && kind === 7;
    return {
      x: ((i + random() * 0.8) / count) * floor.width,
      y: 0,
      z: floor.near + (floor.far - floor.near) * random() ** 1.4,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: random() * TAU,
      spin: 0,
      flip: random() < 0.18 ? Math.PI : 0,
      flipRate: 0,
      size: size * (fragment ? 0.6 : 0.78 + random() * 0.44),
      grip: crumpled ? 0.25 + random() * 0.15 : 0.35 + random() * 0.6,
      drag: 1.6 + random() * 1.4,
      kind,
      phase: random() * TAU,
    };
  });
}

function settleFlip(leaf: LeafState, dt: number, physics: LeafPhysics): void {
  const rest = Math.round(leaf.flip / Math.PI) * Math.PI;
  leaf.flip += (rest - leaf.flip) * Math.min(1, physics.settle * dt);
  leaf.flipRate = 0;
}

function slide(
  leaf: LeafState,
  wind: number,
  dt: number,
  physics: LeafPhysics,
  random: Random,
): void {
  const moving = leaf.vx > 1e-4;
  if (moving || wind > leaf.grip) {
    const ax = leaf.drag * (wind - leaf.vx - leaf.grip * physics.friction);
    const next = leaf.vx + ax * dt;
    leaf.vx = next > 0 ? next : 0;
  } else {
    leaf.vx = 0;
  }
  const strength = wind / leaf.grip - 1.5;
  if (strength > 0 && random() < physics.hopRate * strength * dt) {
    leaf.vy = between(random, physics.hopSpeed) * Math.min(1.4, wind / 1.2);
    leaf.flipRate = (random() < 0.5 ? -1 : 1) * between(random, physics.flipRate);
  }
  leaf.spin += Math.sin(leaf.phase + leaf.x * 9) * leaf.vx * physics.wobble * dt;
}

function fly(leaf: LeafState, wind: number, t: number, dt: number, physics: LeafPhysics): void {
  leaf.vx += physics.airDrag * (wind - leaf.vx) * dt;
  const terminal = physics.gravity / physics.fall;
  leaf.vy += (-physics.gravity - physics.fall * leaf.vy) * dt;
  leaf.vy = Math.max(leaf.vy, -terminal);
  leaf.vz += Math.sin(leaf.phase + t * 4.2) * 0.6 * dt;
  leaf.flip += leaf.flipRate * dt;
  leaf.flipRate *= Math.exp(-1.2 * dt);
}

export function stepLeaf(
  leaf: LeafState,
  t: number,
  dt: number,
  floor: FloorBounds,
  random: Random,
  spec: WindSpec = WIND,
  physics: LeafPhysics = LEAF_PHYSICS,
): void {
  const wind = windAt(spec, leaf.x, t);
  const grounded = leaf.y <= 0 && leaf.vy <= 0;
  if (grounded) {
    leaf.y = 0;
    leaf.vy = 0;
    settleFlip(leaf, dt, physics);
    slide(leaf, wind, dt, physics, random);
  } else {
    fly(leaf, wind, t, dt, physics);
  }

  leaf.x += leaf.vx * dt;
  leaf.y += leaf.vy * dt;
  if (leaf.y < 0) {
    leaf.y = 0;
    leaf.vy = 0;
    leaf.vx *= 0.55;
  }
  leaf.yaw += leaf.spin * dt;
  leaf.spin *= Math.exp(-1.8 * dt);

  leaf.vz += (random() - 0.5) * physics.wander * leaf.vx * dt;
  leaf.vz *= Math.exp(-2 * dt);
  leaf.z += leaf.vz * dt;
  if (leaf.z < floor.near || leaf.z > floor.far) {
    leaf.z = Math.min(floor.far, Math.max(floor.near, leaf.z));
    leaf.vz = 0;
  }

  if (leaf.x - leaf.size > floor.width) {
    leaf.x = -leaf.size * (1 + random());
    leaf.y = 0;
    leaf.vy = 0;
    leaf.z = floor.near + (floor.far - floor.near) * random() ** 1.4;
    leaf.vx = wind * 0.4;
    leaf.flip = random() < 0.18 ? Math.PI : 0;
    leaf.yaw = random() * TAU;
  }
}
